<?php
/**
 * Contrôles de sécurité au niveau du site, indépendants des modules :
 * ce qu'un site créé depuis le site modèle de l'agence hérite et qu'il faut
 * changer avant la mise en ligne, et le lien d'aperçu client du mode
 * maintenance Breakdance.
 *
 * Pour reconnaître une valeur « héritée » sans jamais écrire de secret dans le
 * code, le site modèle enregistre une empreinte (hachée et salée) de ses
 * propres valeurs. Les sites clonés copient cette empreinte avec la base de
 * données : si leurs valeurs donnent la même empreinte, elles n'ont pas été
 * changées depuis le clonage.
 */

namespace WeRocket\Tools\Admin;

class SiteChecks {

    /** Adresse du site modèle de l'agence (non secrète). */
    public const TEMPLATE_HOST = 'tplbreakdance.werocket.ovh';

    /** Titre du site modèle, encore présent sur les clones non renommés. */
    private const TEMPLATE_TITLE = 'TPL Breakdance';

    public const FINGERPRINT_OPTION = 'werocket_template_fingerprint';

    /** Option Breakdance du mode maintenance (Breakdance\MaintenanceMode). */
    private const BREAKDANCE_MAINTENANCE_OPTION = 'maintenance_mode_options';

    public function init(): void {
        add_action('admin_init', [$this, 'record_template_fingerprint']);
    }

    public static function is_template_site(): bool {
        return strtolower((string) wp_parse_url(home_url(), PHP_URL_HOST)) === self::TEMPLATE_HOST;
    }

    /**
     * Sur le site modèle uniquement : tient l'empreinte à jour.
     * Écrit seulement quand une valeur a changé.
     */
    public function record_template_fingerprint(): void {
        if (!self::is_template_site() || !current_user_can('manage_options')) {
            return;
        }

        $stored = get_option(self::FINGERPRINT_OPTION);
        $salt   = is_array($stored) && !empty($stored['salt']) ? (string) $stored['salt'] : wp_generate_password(32, false);

        $fingerprint = [
            'salt'        => $salt,
            'login_slug'  => $this->hash($salt, $this->login_slug()),
            'preview_key' => $this->hash($salt, $this->preview_secret()),
        ];

        if ($fingerprint !== $stored) {
            update_option(self::FINGERPRINT_OPTION, $fingerprint, false);
        }
    }

    /**
     * Problèmes de sécurité détectés, au format des alertes du tableau de bord.
     *
     * @return array<int, array{id:string, title:string, hint:string, action:string, url:string, fix:string}>
     */
    public function problems(): array {
        if (self::is_template_site()) {
            return [];
        }

        $problems    = [];
        $fingerprint = get_option(self::FINGERPRINT_OPTION);
        $salt        = is_array($fingerprint) ? (string) ($fingerprint['salt'] ?? '') : '';

        // Pendant la maquette, c'est bloquant ; sur un site en ligne, c'est « à faire » (voir todos()).
        if (get_option('users_can_register') && $this->in_maintenance()) {
            $problems[] = $this->open_registration();
        }

        if ($this->login_slug_is_inherited($this->login_slug())) {
            $problems[] = [
                'id'     => 'site_template_login_slug',
                'title'  => __('L\'adresse de connexion est celle du site modèle', 'werocket-tools'),
                'hint'   => __('Elle est identique sur tous les sites créés depuis le modèle : la connaître pour un site, c\'est la connaître pour tous. Générez-en une propre à ce site ; la nouvelle adresse s\'affiche dans Sécurité.', 'werocket-tools'),
                'action' => __('Générer une nouvelle adresse', 'werocket-tools'),
                'url'    => '',
                'fix'    => 'regenerate_login_url',
            ];
        }

        if ($this->preview_link_is_inherited()) {
            $problems[] = [
                'id'     => 'site_template_preview_key',
                'title'  => __('Le lien d\'aperçu client est celui du site modèle', 'werocket-tools'),
                'hint'   => __('Un client qui le connaît pourrait voir la maquette d\'un autre client en changeant l\'adresse du site. Générez un lien propre à ce site.', 'werocket-tools'),
                'action' => __('Générer un nouveau lien', 'werocket-tools'),
                'url'    => '',
                'fix'    => 'regenerate_preview_link',
            ];
        } elseif ($this->preview_link_is_weak()) {
            $problems[] = [
                'id'     => 'site_weak_preview_key',
                'title'  => __('Le lien d\'aperçu client est facile à deviner', 'werocket-tools'),
                'hint'   => __('Sa valeur est trop courte : quelqu\'un pourrait la trouver et voir la maquette avant la mise en ligne. Générez un lien plus long.', 'werocket-tools'),
                'action' => __('Générer un nouveau lien', 'werocket-tools'),
                'url'    => '',
                'fix'    => 'regenerate_preview_link',
            ];
        }

        return $problems;
    }

    /**
     * Points à faire (non bloquants) au niveau du site.
     *
     * @return array<int, array{id:string, title:string, hint:string, action:string, url:string, fix:string}>
     */
    public function todos(): array {
        if (self::is_template_site()) {
            return [];
        }
        $todos = [];
        if (get_option('users_can_register') && !$this->in_maintenance()) {
            $todos[] = $this->open_registration();
        }
        if (trim((string) get_option('blogname')) !== self::TEMPLATE_TITLE) {
            return $todos;
        }
        return [...$todos, [
            'id'     => 'site_template_title',
            'title'  => __('Le titre du site est encore « TPL Breakdance »', 'werocket-tools'),
            'hint'   => __('Il apparaît dans les onglets du navigateur et dans les résultats de Google. Remplacez-le par le nom du client.', 'werocket-tools'),
            'action' => __('Renommer le site', 'werocket-tools'),
            'url'    => admin_url('options-general.php'),
            'fix'    => '',
        ]];
    }

    /** @return array{id:string, title:string, hint:string, action:string, url:string, fix:string} */
    private function open_registration(): array {
        return [
            'id'     => 'site_open_registration',
            'title'  => __('N\'importe qui peut se créer un compte sur ce site', 'werocket-tools'),
            'hint'   => __('L\'option « Tout le monde peut s\'enregistrer » est cochée : des robots peuvent créer des comptes à la chaîne. Les comptes clients WooCommerce ne sont pas concernés : ils ont leur propre réglage.', 'werocket-tools'),
            'action' => __('Fermer les inscriptions', 'werocket-tools'),
            'url'    => '',
            'fix'    => 'disable_registration',
        ];
    }

    private function in_maintenance(): bool {
        return in_array((string) ($this->maintenance_options()['mode'] ?? ''), ['maintenance', 'coming-soon'], true);
    }

    /**
     * Lien d'aperçu client : présent seulement quand le mode maintenance
     * Breakdance est actif et que le lien secret est activé.
     *
     * @return array{url:string, inherited:bool}|null
     */
    public function preview_link(): ?array {
        $options = $this->maintenance_options();
        $mode    = (string) ($options['mode'] ?? '');
        if (!in_array($mode, ['maintenance', 'coming-soon'], true) || ($options['url-params'] ?? '') !== 'on') {
            return null;
        }
        $key   = (string) ($options['url-params-key'] ?? '');
        $value = (string) ($options['url-params-value'] ?? '');
        if ($key === '' || $value === '') {
            return null;
        }
        return [
            'url'       => add_query_arg($key, $value, home_url('/')),
            'inherited' => $this->preview_link_is_inherited(),
            'weak'      => $this->preview_link_is_weak(),
        ];
    }

    /** Remplace la clé du lien d'aperçu par une clé propre à ce site. */
    public function regenerate_preview_link(): bool {
        $options = $this->maintenance_options();
        if ($options === []) {
            return false;
        }
        $key   = strtolower(wp_generate_password(12, false));
        $value = strtolower(wp_generate_password(24, false));

        if (function_exists('\Breakdance\MaintenanceMode\applyOptionsChanges')) {
            \Breakdance\MaintenanceMode\applyOptionsChanges([
                'urlParamBypass' => ['enabled' => true, 'key' => $key, 'value' => $value],
            ]);
            return true;
        }
        if (!function_exists('\Breakdance\Data\set_global_option')) {
            return false;
        }
        $options['url-params']       = 'on';
        $options['url-params-key']   = $key;
        $options['url-params-value'] = $value;
        unset($options['url-params-expiry']);
        \Breakdance\Data\set_global_option(self::BREAKDANCE_MAINTENANCE_OPTION, $options);
        return true;
    }

    public function disable_registration(): bool {
        update_option('users_can_register', 0);
        return !get_option('users_can_register');
    }

    /** Valeur du lien secret trop courte pour résister à un essai au hasard (les nôtres font 24 caractères). */
    private function preview_link_is_weak(): bool {
        $options = $this->maintenance_options();
        return in_array((string) ($options['mode'] ?? ''), ['maintenance', 'coming-soon'], true)
            && ($options['url-params'] ?? '') === 'on'
            && strlen((string) ($options['url-params-value'] ?? '')) < 16;
    }

    private function preview_link_is_inherited(): bool {
        $fingerprint = get_option(self::FINGERPRINT_OPTION);
        $salt        = is_array($fingerprint) ? (string) ($fingerprint['salt'] ?? '') : '';
        $secret      = $this->preview_secret();
        return !self::is_template_site()
            && $salt !== ''
            && $secret !== ''
            && hash_equals((string) ($fingerprint['preview_key'] ?? ''), $this->hash($salt, $secret));
    }

    /** Adresse de connexion en vigueur, gérée par WeRocket Tools ou ASE ('' si aucune). */
    private function login_slug(): string {
        return \WeRocket\Tools\Modules\Security\SecurityModule::login_info()['slug'];
    }

    /** Cette adresse de connexion est-elle celle du site modèle ? */
    public function login_slug_is_inherited(string $slug): bool {
        $fingerprint = get_option(self::FINGERPRINT_OPTION);
        $salt        = is_array($fingerprint) ? (string) ($fingerprint['salt'] ?? '') : '';
        return $salt !== '' && $slug !== '' && hash_equals((string) ($fingerprint['login_slug'] ?? ''), $this->hash($salt, $slug));
    }

    public function regenerate_login_url(): bool {
        return \WeRocket\Tools\Modules\Security\SecurityModule::regenerate()['slug'] !== '';
    }

    /** Clé + valeur du lien secret Breakdance ('' si absent). */
    private function preview_secret(): string {
        $options = $this->maintenance_options();
        if (($options['url-params'] ?? '') !== 'on') {
            return '';
        }
        $key   = (string) ($options['url-params-key'] ?? '');
        $value = (string) ($options['url-params-value'] ?? '');
        return $key !== '' && $value !== '' ? $key . '=' . $value : '';
    }

    /** @return array<string, mixed> */
    private function maintenance_options(): array {
        if (!function_exists('\Breakdance\Data\get_global_option')) {
            return [];
        }
        $options = \Breakdance\Data\get_global_option(self::BREAKDANCE_MAINTENANCE_OPTION);
        return is_array($options) ? $options : [];
    }

    private function hash(string $salt, string $value): string {
        return $value === '' ? '' : hash_hmac('sha256', $value, $salt);
    }
}
