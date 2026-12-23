<?php
/**
 * État du tableau de bord admin : environnement (versions, WooCommerce,
 * mise à jour disponible) et liste « À traiter » calculée à partir des
 * réglages réels de chaque module actif.
 */

namespace WeRocket\Tools\Admin;

use WeRocket\Tools\Modules\Cookies\LegalPages;
use WeRocket\Tools\Modules\Cookies\Scanner\ScanStorage;
use WeRocket\Tools\Modules\ModuleManager;

class DashboardStatus {

    /** Un scan resté « running » au-delà de ce délai est considéré bloqué. */
    private const STUCK_SCAN_AFTER = HOUR_IN_SECONDS;

    /** Bloque la mise en ligne (juridique, sécurité). */
    public const BLOCKING = 'blocking';
    /** À faire, sans bloquer la mise en ligne. */
    public const TODO = 'todo';

    private ModuleManager $module_manager;
    private SiteChecks $site_checks;

    public function __construct(ModuleManager $module_manager) {
        $this->module_manager = $module_manager;
        $this->site_checks    = new SiteChecks();
    }

    /** Seulement les problèmes bloquants (accueil WordPress, notice de l'admin). */
    public function blocking_alerts(): array {
        $active = array_keys($this->module_manager->get_active_modules());
        return array_values(array_filter(
            $this->alerts($active),
            static fn(array $a): bool => $a['severity'] === self::BLOCKING
        ));
    }

    public function get(): array {
        $all    = $this->module_manager->get_all_modules();
        $active = $this->module_manager->get_active_modules();

        return [
            'user'        => wp_get_current_user()->display_name,
            'plugin'      => [
                'version' => WEROCKET_TOOLS_VERSION,
                'update'  => $this->available_update(),
            ],
            'wordpress'   => get_bloginfo('version'),
            'woocommerce' => defined('WC_VERSION') ? WC_VERSION : null,
            'modules'     => [
                'active' => count($active),
                'total'  => count($all),
            ],
            'alerts'      => $this->alerts(array_keys($active)),
            'preview'     => $this->site_checks->preview_link(),
        ];
    }

    /** Version disponible détectée par Plugin Update Checker, ou null. */
    private function available_update(): ?string {
        $updates = get_site_transient('update_plugins');
        $item    = is_object($updates) ? ($updates->response[WEROCKET_TOOLS_PLUGIN_BASENAME] ?? null) : null;
        $version = is_object($item) ? (string) ($item->new_version ?? '') : '';
        return $version !== '' && version_compare($version, WEROCKET_TOOLS_VERSION, '>') ? $version : null;
    }

    /**
     * @param string[] $active_ids
     * @return array<int, array{id:string, module:string, title:string, hint:string, action:string, section:string}>
     */
    private function alerts(array $active_ids): array {
        $alerts = [];
        $is = static fn(string $id): bool => in_array($id, $active_ids, true);

        foreach ($this->site_checks->problems() as $p) {
            $alerts[] = $this->alert($p['id'], '', $p['title'], $p['hint'], $p['action'], '', self::BLOCKING, $p['url'], $p['fix']);
        }
        foreach ($this->site_checks->todos() as $p) {
            $alerts[] = $this->alert($p['id'], '', $p['title'], $p['hint'], $p['action'], '', self::TODO, $p['url'], $p['fix']);
        }

        if ($is('cookies')) {
            array_push($alerts, ...$this->cookies_alerts($is('company_info')));
        }
        if ($is('google_reviews')) {
            $place_id = $this->settings('google_reviews')['google_place_id'] ?? '';
            if (trim((string) $place_id) === '') {
                $alerts[] = $this->alert('reviews_place_id', 'google_reviews',
                    __('Renseignez l\'identifiant de votre fiche Google', 'werocket-tools'),
                    __('Sans l\'identifiant de la fiche Google, aucun avis ne peut être affiché.', 'werocket-tools'),
                    __('Configurer', 'werocket-tools'), '', self::TODO);
            }
        }
        if ($is('company_info')) {
            $company = $this->settings('company_info');
            if (trim((string) ($company['siret'] ?? '')) === '' || trim((string) ($company['name'] ?? '')) === '') {
                $agency_cleared = (bool) get_option(\WeRocket\Tools\Modules\CompanyInfo\LegalIdentityGuard::CLEARED_OPTION);
                $alerts[] = $this->alert('company_identity', 'company_info',
                    $agency_cleared
                        ? __('Renseignez la société du client', 'werocket-tools')
                        : __('Complétez les informations de votre société', 'werocket-tools'),
                    $agency_cleared
                        ? __('Les informations de l\'agence héritées du site modèle ont été retirées : saisissez le SIRET du client, il sera l\'éditeur des mentions légales et le responsable du traitement.', 'werocket-tools')
                        : __('Elles alimentent les mentions légales et la politique de confidentialité.', 'werocket-tools'),
                    __('Renseigner la société', 'werocket-tools'), '', self::BLOCKING);
            }
        }

        if ($is('seo')) {
            $state = \WeRocket\Tools\Modules\Seo\SeoModule::link_state();
            if ($state !== 'ok') {
                $alerts[] = $this->alert('seo_link', 'seo',
                    $state !== 'none'
                        ? __('Reliez à nouveau le site à Google et Bing', 'werocket-tools')
                        : __('Reliez le site à Google et Bing', 'werocket-tools'),
                    $state === 'moved'
                        ? __('Le site a changé d\'adresse depuis sa liaison : les statistiques et les balises de validation ne suivent plus.', 'werocket-tools')
                        : ($state === 'broken'
                        ? __('La liaison n\'est plus lisible sur ce site (clés WordPress changées) : les balises restent en place, mais les statistiques ne remontent plus.', 'werocket-tools')
                        : __('Une fois le site à son adresse définitive : validation Search Console et Bing, envoi du sitemap, statistiques dans WordPress.', 'werocket-tools')),
                    __('Relier le site', 'werocket-tools'), '', self::TODO);
            }
        }

        $woo_active = class_exists('WooCommerce');
        foreach (['retractation', 'click_collect'] as $id) {
            if ($is($id) && !$woo_active) {
                $alerts[] = $this->alert($id . '_woocommerce', $id,
                    __('WooCommerce n\'est pas actif', 'werocket-tools'),
                    __('Ce module reste inopérant tant que WooCommerce n\'est pas activé.', 'werocket-tools'),
                    __('Voir', 'werocket-tools'), '', self::TODO);
            }
        }
        if ($is('click_collect') && $woo_active) {
            $locations = $this->settings('click_collect')['locations'] ?? [];
            $enabled   = array_filter((array) $locations, static fn($l) => is_array($l) && !empty($l['enabled']));
            if (!$enabled) {
                $alerts[] = $this->alert('click_collect_locations', 'click_collect',
                    __('Ajoutez un lieu de retrait actif', 'werocket-tools'),
                    __('Le Clic & Collect n\'est pas proposé à la commande tant qu\'aucun lieu de retrait n\'est actif.', 'werocket-tools'),
                    __('Ajouter', 'werocket-tools'), '', self::TODO);
            }
        }

        return $alerts;
    }

    private function cookies_alerts(bool $company_info_active): array {
        $alerts   = [];
        $settings = $this->settings('cookies');

        $legal   = LegalPages::resolve($settings);
        $missing = array_keys(array_filter($legal, static fn(array $page): bool => $page['url'] === ''));
        if ($missing) {
            $alerts[] = $this->alert('cookies_legal_links', 'cookies',
                count($missing) === 2
                    ? __('Aucune page de confidentialité ni de mentions légales pour le bandeau cookies', 'werocket-tools')
                    : ($missing[0] === 'privacy'
                        ? __('Aucune page de politique de confidentialité pour le bandeau cookies', 'werocket-tools')
                        : __('Aucune page de mentions légales pour le bandeau cookies', 'werocket-tools')),
                __('Le bandeau doit permettre de lire ces pages avant de choisir. Créez-les (elles peuvent afficher les textes d\'Infos société), elles seront liées automatiquement.', 'werocket-tools'),
                __('Créer la page', 'werocket-tools'), '', self::BLOCKING, admin_url('post-new.php?post_type=page'));
        }

        $stuck = array_filter(
            (new ScanStorage())->get_all_lite(),
            static fn(array $s): bool => ($s['status'] ?? '') === ScanStorage::STATUS_RUNNING
                && (int) ($s['started_at'] ?? 0) < time() - self::STUCK_SCAN_AFTER
        );
        if ($stuck) {
            $oldest = min(array_map(static fn(array $s): int => (int) $s['started_at'], $stuck));
            $alerts[] = $this->alert('cookies_stuck_scans', 'cookies',
                sprintf(
                    /* translators: 1: number of scans, 2: date */
                    _n('%1$d scan de cookies est resté bloqué depuis le %2$s', '%1$d scans de cookies sont restés bloqués depuis le %2$s', count($stuck), 'werocket-tools'),
                    count($stuck),
                    wp_date('j F', $oldest)
                ),
                __('Relancez une analyse du site pour détecter les nouveaux traceurs.', 'werocket-tools'),
                __('Relancer', 'werocket-tools'), 'services', self::TODO);
        }

        $prechecked = array_filter(
            (array) ($settings['services'] ?? []),
            static fn($s) => is_array($s) && !empty($s['enabled']) && empty($s['required']) && !empty($s['default'])
        );
        if (!empty($settings['default']) || $prechecked) {
            $alerts[] = $this->alert('cookies_prechecked', 'cookies',
                __('Les services sont pré-cochés par défaut', 'werocket-tools'),
                __('Le RGPD exige un consentement actif du visiteur.', 'werocket-tools'),
                __('Corriger', 'werocket-tools'), !empty($settings['default']) ? 'behavior' : 'services', self::BLOCKING);
        }

        return $alerts;
    }

    private function settings(string $module_id): array {
        $module = $this->module_manager->get_module($module_id);
        return $module ? $module->get_settings() : [];
    }

    /**
     * $module   : module concerné ('' = réglage du site, hors modules).
     * $section  : sous-onglet de la page du module à ouvrir (paramètre ?section=).
     * $severity : self::BLOCKING ou self::TODO.
     * $url      : lien vers un autre écran de l'admin WordPress ('' = page du module).
     * $fix      : correction faite par le plugin en un clic ('' = aucune).
     */
    private function alert(string $id, string $module, string $title, string $hint, string $action, string $section, string $severity, string $url = '', string $fix = ''): array {
        return compact('id', 'module', 'title', 'hint', 'action', 'section', 'severity', 'url', 'fix');
    }
}
