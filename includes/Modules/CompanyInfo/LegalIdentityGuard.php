<?php
/**
 * Garde-fou : l'éditeur des pages légales doit être le client, jamais l'agence.
 *
 * Deux sources faisaient publier AF Media (société de l'agence) comme éditeur
 * et responsable du traitement sur les sites clients :
 *
 * 1. Les textes légaux enregistrés. L'ancien modèle par défaut de la politique
 *    de confidentialité écrivait AF Media et hello@werocket.fr en dur, et
 *    l'admin enregistre ce texte dans l'option de chaque site : corriger le
 *    fichier du plugin ne suffit pas. On remplace, une seule fois par site, ces
 *    passages précis par des variables {company.*}, sans toucher au reste du
 *    texte (les retouches faites à la main sont conservées).
 *    Exception : « AF Media (Werocket) » dans la phrase « Sous-traitants » est
 *    exact, l'agence y est citée comme prestataire. La v2 (1.2.34) l'avait
 *    remplacé aussi ; la v3 le rétablit.
 *
 * 2. L'identité héritée du site modèle. Un site créé depuis le modèle arrive
 *    avec le SIREN de l'agence dans werocket_company_info_settings et la fiche
 *    werocket_company. Sur tout site qui n'est pas celui de l'agence, cette
 *    identité (et le logo associé) est vidée : le tableau de bord demande alors
 *    de renseigner le client, et les pages légales ne nomment plus l'agence.
 */

namespace WeRocket\Tools\Modules\CompanyInfo;

if (!defined('ABSPATH')) {
    exit;
}

final class LegalIdentityGuard {

    /** SIREN des sociétés de l'agence (AF Media). Filtre : werocket_company_agency_sirens. */
    private const AGENCY_SIRENS = ['492765318'];

    /** Domaines où l'identité de l'agence est légitime. Filtre : werocket_company_agency_hosts. */
    private const AGENCY_HOSTS = ['werocket.fr'];

    /** Version des corrections de textes légaux déjà appliquées sur le site. */
    private const LEGAL_VERSION        = 3;
    private const LEGAL_VERSION_OPTION = 'werocket_company_legal_version';

    /** Horodatage du retrait de l'identité de l'agence (affiché dans le tableau de bord). */
    public const CLEARED_OPTION = 'werocket_company_agency_identity_cleared';

    /** Champs d'identité vidés quand ils appartiennent à l'agence. */
    private const IDENTITY_FIELDS = [
        'siren', 'siret', 'name', 'commercial_name', 'legal_form', 'capital', 'rcs', 'vat',
        'ape_code', 'ape_label', 'director', 'creation_date',
        'street', 'postal_code', 'city', 'phone', 'email', 'website',
    ];

    private CompanyInfoModule $module;

    public function __construct(CompanyInfoModule $module) {
        $this->module = $module;
        // Après l'enregistrement du CPT (init 10) : save_settings() synchronise la fiche.
        add_action('init', [$this, 'run'], 99);
    }

    public function run(): void {
        $stored = get_option('werocket_company_info_settings', false);
        if (!is_array($stored)) {
            return; // jamais enregistré : les modèles par défaut (déjà corrigés) s'appliquent
        }

        $changed       = false;
        $legal_version = (int) get_option(self::LEGAL_VERSION_OPTION, 0);

        if ($legal_version < self::LEGAL_VERSION) {
            foreach (['legal_privacy' => 'privacy', 'legal_mentions' => 'mentions'] as $key => $type) {
                if (!isset($stored[$key]) || !is_string($stored[$key]) || $stored[$key] === '') continue;
                // Déjà passé par la v2 : ne pas rejouer ses remplacements sur un texte
                // retouché depuis, seulement réparer la phrase « Sous-traitants ».
                $fixed = $legal_version < 2 ? self::fix_legal_text($stored[$key], $type) : $stored[$key];
                if ($type === 'privacy') {
                    $fixed = self::restore_agency_subcontractor($fixed);
                }
                if ($fixed !== $stored[$key]) {
                    $stored[$key] = $fixed;
                    $changed = true;
                }
            }
        }

        $cleared = false;
        if ($this->has_agency_identity($stored) && !$this->is_agency_site()) {
            foreach (self::IDENTITY_FIELDS as $field) {
                $stored[$field] = '';
            }
            $stored['logo_id'] = 0; // logo de l'agence ou placeholder du modèle
            $changed = $cleared = true;
        }

        if ($changed) {
            try {
                if (!$this->module->save_settings($stored)) return;
            } catch (\Throwable $e) {
                error_log('[WeRocketTools] LegalIdentityGuard : ' . $e->getMessage());
                return;
            }
            if ($cleared) {
                update_option(self::CLEARED_OPTION, time(), false);
            }
        }

        if ($legal_version < self::LEGAL_VERSION) {
            update_option(self::LEGAL_VERSION_OPTION, self::LEGAL_VERSION, true);
        }
    }

    /** @param array<string,mixed> $settings */
    private function has_agency_identity(array $settings): bool {
        $sirens = (array) apply_filters('werocket_company_agency_sirens', self::AGENCY_SIRENS);
        $siren  = preg_replace('/\D/', '', (string) ($settings['siren'] ?? ''));
        $siret  = preg_replace('/\D/', '', (string) ($settings['siret'] ?? ''));
        foreach ($sirens as $agency) {
            $agency = preg_replace('/\D/', '', (string) $agency);
            if ($agency === '') continue;
            if ($siren === $agency || str_starts_with((string) $siret, $agency)) return true;
        }
        return false;
    }

    private function is_agency_site(): bool {
        $host  = strtolower((string) wp_parse_url(home_url(), PHP_URL_HOST));
        $hosts = (array) apply_filters('werocket_company_agency_hosts', self::AGENCY_HOSTS);
        foreach ($hosts as $agency_host) {
            $agency_host = strtolower(trim((string) $agency_host));
            if ($agency_host !== '' && ($host === $agency_host || str_ends_with($host, '.' . $agency_host))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Rétablit l'agence comme sous-traitant là où la v2 avait mis le client :
     * « {company.commercial_name} (Werocket) » → « AF Media (Werocket) ».
     * La mention « (Werocket) » ne peut désigner que l'agence. Idempotent.
     */
    public static function restore_agency_subcontractor(string $html): string {
        return preg_replace(
            '/\{company\.commercial_name\}(?=(?:\s|&nbsp;|\x{00A0}|<[^>]*>)*\(\s*Werocket\s*\))/iu',
            'AF Media',
            $html
        ) ?? $html;
    }

    /**
     * Remplace dans un texte légal les seuls passages qui désignent l'agence
     * (AF Media, son RCS, son adresse, sa gérante, hello@werocket.fr comme
     * contact RGPD) par des variables. Idempotent ; le reste du texte est
     * laissé tel quel. Sert aussi à produire les modèles par défaut.
     */
    public static function fix_legal_text(string $html, string $type): string {
        $sp = '(?:\s|&nbsp;|\x{00A0})+';
        $re = static fn(string $phrase): string => '/' . str_replace(' ', $sp, preg_quote($phrase, '/')) . '/iu';

        if ($type === 'privacy') {
            $html = preg_replace(
                '/la société AF' . $sp . 'Media,' . $sp . 'une' . $sp . 'SARL.{0,400}?AYZAC\./isu',
                'la société {company.name}, {company.legal_form} immatriculée sous le numéro SIREN {company.siren}, dont le siège social est situé au {company.address}. Elle est représentée par {company.director}.',
                $html
            ) ?? $html;

            // Dates de mise en ligne de la politique de l'agence (2023), fausses pour un site client.
            $html = preg_replace(
                $re('La présente politique de confidentialité a été mise en ligne le 25/05/2023. La politique de confidentialité a été modifiée le 25/05/2023.'),
                '',
                $html
            ) ?? $html;
            $html = preg_replace('/(<p>)(?:\s|&nbsp;|\x{00A0})+(En cas de modification)/u', '$1$2', $html) ?? $html;

            // Sauf « AF Media (Werocket) » : l'agence, citée à raison comme sous-traitant.
            $html = preg_replace(
                '/AF' . $sp . 'Media(?!(?:\s|&nbsp;|\x{00A0}|<[^>]*>)*\(\s*Werocket\s*\))/iu',
                '{company.commercial_name}',
                $html
            ) ?? $html;
            $html = str_ireplace('hello@werocket.fr', '{company.email}', $html);
            return $html;
        }

        if ($type === 'mentions') {
            // Contact RGPD (section « Données personnelles ») : l'email du client,
            // pas celui de l'agence. La section « Agence de création » garde
            // hello@werocket.fr : c'est le crédit de l'agence, pas l'éditeur.
            $start = stripos($html, 'Pour exercer vos droits');
            if ($start !== false) {
                $end = stripos($html, '<h3', $start);
                $end = $end === false ? strlen($html) : $end;
                $chunk = substr($html, $start, $end - $start);
                $fixed = str_ireplace('hello@werocket.fr', '{company.email}', $chunk);
                $fixed = preg_replace('/Site' . $sp . ':/u', 'Email :', $fixed) ?? $fixed;
                $html = substr($html, 0, $start) . $fixed . substr($html, $end);
            }

            // Éditeur : raison sociale, SIRET et responsable de la publication
            // (obligatoire, loi LCEN art. 6), ajoutés après la ligne SIREN.
            if (stripos($html, '{company.director}') === false) {
                $html = preg_replace(
                    '/(\{company\.siren\}.*?<\/p>)/su',
                    '$1<p><strong>SIRET :&nbsp;{company.siret}</strong></p><p><strong>Raison sociale :&nbsp;{company.name}</strong></p><p><strong>Responsable de la publication :&nbsp;{company.director}</strong></p>',
                    $html,
                    1
                ) ?? $html;
            }
            return $html;
        }

        return $html;
    }
}
