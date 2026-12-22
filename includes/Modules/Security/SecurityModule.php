<?php
/**
 * Module « Sécurité » : adresse de connexion personnalisée, limite des
 * tentatives de connexion, identifiants des auteurs masqués et adresses email
 * protégées des robots (reprend ces fonctions d'Admin and Site Enhancements).
 *
 * Tant qu'ASE gère encore une fonction (extension active et réglage allumé),
 * l'équivalent ici reste en veille : rien ne change sur le site. Les réglages
 * d'ASE sont recopiés une fois ; quand on coupe ASE, ce module prend le relais
 * avec la même adresse.
 */

namespace WeRocket\Tools\Modules\Security;

use WeRocket\Tools\Admin\SiteChecks;
use WeRocket\Tools\Modules\AbstractModule;

class SecurityModule extends AbstractModule {

    protected string $id = 'security';
    protected string $name = 'Sécurité';
    protected string $description = 'Adresse de connexion propre à ce site, limite des tentatives, identifiants des auteurs et emails cachés aux robots.';
    protected string $icon = '';
    protected string $option_key = 'werocket_security_settings';

    private const ASE_OPTION      = 'admin_site_enhancements';
    private const PLUGIN_OPTION   = 'werocket_tools_options';
    private const MIGRATED_OPTION = 'werocket_security_migrated';
    private const PRIVACY_MIGRATED_OPTION = 'werocket_security_privacy_migrated';
    public const CHANGED_OPTION   = 'werocket_login_url_changed';
    private const RESERVED        = ['wp-admin', 'wp-login', 'wp-content', 'wp-includes', 'wp-json', 'login', 'admin', 'dashboard', 'not_found', 'feed', 'sitemap'];

    public function __construct() {
        self::migrate_from_ase();
        add_action('wp_abilities_api_categories_init', [$this, 'register_ability_category']);
        add_action('wp_abilities_api_init', [$this, 'register_abilities']);
    }

    public function init(): void {
        $s = $this->get_settings();
        if (!empty($s['login_url_enabled']) && self::valid_slug($s['login_slug']) && !self::ase_handles('change_login_url')
            && !(defined('WEROCKET_DISABLE_LOGIN_URL') && WEROCKET_DISABLE_LOGIN_URL)) {
            (new LoginUrl($s['login_slug'], $s['redirect_slug']))->register();
        }
        if (!empty($s['limit_login_enabled']) && !self::ase_handles('limit_login_attempts')) {
            (new LoginLimiter((int) $s['login_max_attempts'], (int) $s['login_lock_minutes'], (int) $s['login_max_lockouts']))->register();
        }
        if (!empty($s['hide_author_slugs']) && !self::ase_handles('obfuscate_author_slugs')) {
            (new AuthorSlugs())->register();
        }
        if (!empty($s['email_shortcode']) && !self::ase_handles('obfuscate_email_address')) {
            (new EmailShortcode())->register();
        }
        add_action('admin_init', [$this, 'replace_inherited_login_slug']);
        add_action('admin_notices', [$this, 'changed_notice']);
    }

    /** Pendant 7 jours après un changement d'adresse, la rappeler aux administrateurs. */
    public function changed_notice(): void {
        $changed = (int) get_option(self::CHANGED_OPTION, 0);
        if (!current_user_can('manage_options') || $changed < time() - 7 * DAY_IN_SECONDS) {
            return;
        }
        $info = self::login_info();
        if ($info['managed_by'] === 'none') {
            return;
        }
        printf(
            '<div class="notice notice-warning system-notice"><p><strong>%s</strong> <code>%s</code> %s <a href="%s">%s</a></p></div>',
            esc_html__('Nouvelle adresse de connexion :', 'werocket-tools'),
            esc_html($info['login_url']),
            esc_html__('Notez-la et transmettez-la aux personnes qui se connectent à ce site.', 'werocket-tools'),
            esc_url(admin_url('admin.php?page=werocket-tools&tab=security')),
            esc_html__('Voir dans Sécurité', 'werocket-tools')
        );
    }

    public function render_settings(): void {}

    protected function get_default_settings(): array {
        return [
            'login_url_enabled'   => false,
            'login_slug'          => '',
            'redirect_slug'       => 'not_found',
            'limit_login_enabled' => true,
            'login_max_attempts'  => 3,
            'login_lock_minutes'  => 20,
            'login_max_lockouts'  => 3,
            'hide_author_slugs'   => true,
            'email_shortcode'     => true,
        ];
    }

    protected function sanitize_settings(array $data): array {
        $slug = strtolower(trim((string) ($data['login_slug'] ?? '')));
        $redirect = strtolower(trim((string) ($data['redirect_slug'] ?? 'not_found')));
        $enabled = !empty($data['login_url_enabled']);
        if ($enabled && !self::valid_slug($slug)) {
            $slug = self::generate_slug(); // jamais d'adresse vide ou devinable
        }
        return [
            'login_url_enabled'   => $enabled,
            'login_slug'          => self::valid_slug($slug) ? $slug : '',
            'redirect_slug'       => preg_match('/^[a-z0-9_-]{1,64}$/', $redirect) ? $redirect : 'not_found',
            'limit_login_enabled' => !empty($data['limit_login_enabled']),
            'login_max_attempts'  => max(2, min(20, absint($data['login_max_attempts'] ?? 3))),
            'login_lock_minutes'  => max(5, min(1440, absint($data['login_lock_minutes'] ?? 20))),
            'login_max_lockouts'  => max(1, min(20, absint($data['login_max_lockouts'] ?? 3))),
            'hide_author_slugs'   => !empty($data['hide_author_slugs']),
            'email_shortcode'     => !empty($data['email_shortcode']),
        ];
    }

    public function get_admin_settings(): array {
        $info = self::login_info();
        return $this->get_settings() + [
            'home_url'        => home_url('/'),
            'login_url'       => $info['login_url'],
            'managed_by'      => $info['managed_by'],
            'ase_limit'       => self::ase_handles('limit_login_attempts'),
            'ase_authors'     => self::ase_handles('obfuscate_author_slugs'),
            'ase_email'       => self::ase_handles('obfuscate_email_address'),
            'kill_switch'     => defined('WEROCKET_DISABLE_LOGIN_URL') && WEROCKET_DISABLE_LOGIN_URL,
            'changed_at'      => (int) get_option(self::CHANGED_OPTION, 0),
        ];
    }

    // ── Adresse ──────────────────────────────────────────────────────────

    public static function valid_slug(string $slug): bool {
        return (bool) preg_match('/^[a-z0-9][a-z0-9_-]{3,63}$/', $slug) && !in_array($slug, self::RESERVED, true);
    }

    /** Chaîne aléatoire de 16 lettres et chiffres (≈ 82 bits). */
    public static function generate_slug(): string {
        $alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
        $slug = '';
        for ($i = 0; $i < 16; $i++) {
            $slug .= $alphabet[random_int(0, 35)];
        }
        return ctype_digit($slug[0]) ? 'w' . substr($slug, 1) : $slug;
    }

    private static function ase(): array {
        $o = get_option(self::ASE_OPTION, []);
        return is_array($o) ? $o : [];
    }

    /**
     * ASE est-il actif ? Ses réglages ne sont repris que dans ce cas : sur un
     * site où ASE a été désactivé, ses réglages restés en base ne doivent pas
     * rallumer d'eux-mêmes une ancienne adresse de connexion ou un ancien habillage.
     */
    public static function ase_active(): bool {
        return defined('ASENHA_VERSION');
    }

    /** ASE est-il actif avec cette fonction allumée ? */
    public static function ase_handles(string $feature): bool {
        return defined('ASENHA_VERSION') && !empty(self::ase()[$feature]);
    }

    private static function own(): array {
        $s = get_option('werocket_security_settings', []);
        return is_array($s) ? $s : [];
    }

    /**
     * Adresse de connexion en vigueur et qui la gère.
     * @return array{login_url:string, slug:string, managed_by:string}
     */
    public static function login_info(): array {
        if (self::ase_handles('change_login_url') && !empty(self::ase()['custom_login_slug'])) {
            $slug = (string) self::ase()['custom_login_slug'];
            return ['login_url' => home_url('/' . $slug . '/'), 'slug' => $slug, 'managed_by' => 'ase'];
        }
        $own = self::own();
        $active = !empty(get_option(self::PLUGIN_OPTION, [])['active_modules']['security']);
        if ($active && !empty($own['login_url_enabled']) && self::valid_slug((string) ($own['login_slug'] ?? ''))
            && !(defined('WEROCKET_DISABLE_LOGIN_URL') && WEROCKET_DISABLE_LOGIN_URL)) {
            return ['login_url' => home_url('/' . $own['login_slug'] . '/'), 'slug' => (string) $own['login_slug'], 'managed_by' => 'werocket'];
        }
        return ['login_url' => wp_login_url(), 'slug' => '', 'managed_by' => 'none'];
    }

    /**
     * Nouvelle adresse aléatoire, appliquée là où l'adresse est gérée (ASE pendant
     * la transition, sinon ce module, qui est activé au besoin).
     * @return array{login_url:string, slug:string, managed_by:string}
     */
    public static function regenerate(): array {
        $slug = self::generate_slug();
        if (self::ase_handles('change_login_url')) {
            $ase = self::ase();
            $ase['custom_login_slug'] = $slug;
            update_option(self::ASE_OPTION, $ase);
        }
        $own = array_merge(self::own(), ['login_url_enabled' => true, 'login_slug' => $slug]);
        update_option('werocket_security_settings', $own);
        $options = get_option(self::PLUGIN_OPTION, []);
        $options = is_array($options) ? $options : [];
        $options['active_modules']['security'] = true;
        update_option(self::PLUGIN_OPTION, $options);
        update_option(self::CHANGED_OPTION, time(), false);
        return ['login_url' => home_url('/' . $slug . '/'), 'slug' => $slug, 'managed_by' => self::ase_handles('change_login_url') ? 'ase' : 'werocket'];
    }

    /** Site cloné : l'adresse héritée du site modèle est remplacée dès qu'un administrateur passe dans l'admin. */
    public function replace_inherited_login_slug(): void {
        if (!current_user_can('manage_options') || wp_doing_ajax() || SiteChecks::is_template_site()) {
            return;
        }
        $info = self::login_info();
        if ($info['managed_by'] === 'werocket' && (new SiteChecks())->login_slug_is_inherited($info['slug'])) {
            self::regenerate();
        }
    }

    // ── Reprise des réglages d'ASE (une fois par site) ───────────────────

    private static function migrate_from_ase(): void {
        if (!self::ase_active()) {
            return; // reprise remise au jour où ASE sera actif, sinon jamais
        }
        if (get_option(self::MIGRATED_OPTION)) {
            self::migrate_privacy_once();
            return;
        }
        $ase = self::ase();
        $own = self::own();
        $activate = false;
        if (!empty($ase['change_login_url']) && self::valid_slug(strtolower((string) ($ase['custom_login_slug'] ?? '')))) {
            $own['login_url_enabled'] = true;
            $own['login_slug'] = strtolower((string) $ase['custom_login_slug']);
            $own['redirect_slug'] = (string) (($ase['default_login_redirect_slug'] ?? '') ?: 'not_found');
            $activate = true;
        }
        if (!empty($ase['limit_login_attempts'])) {
            $own['limit_login_enabled'] = true;
            $own['login_max_attempts'] = (int) (($ase['login_fails_allowed'] ?? 3) ?: 3);
            $own['login_max_lockouts'] = (int) (($ase['login_lockout_maxcount'] ?? 3) ?: 3);
            $activate = true;
        }
        $own = self::take_ase_privacy($ase, $own);
        if (!empty($ase['obfuscate_author_slugs']) || !empty($ase['obfuscate_email_address'])) {
            $activate = true;
        }
        if ($own !== self::own()) {
            update_option('werocket_security_settings', $own);
        }
        if ($activate) {
            $options = get_option(self::PLUGIN_OPTION, []);
            $options = is_array($options) ? $options : [];
            $options['active_modules']['security'] = true;
            update_option(self::PLUGIN_OPTION, $options);
        }
        update_option(self::MIGRATED_OPTION, time(), false);
        update_option(self::PRIVACY_MIGRATED_OPTION, time(), false);
    }

    /** Auteurs et emails : reprend l'état d'ASE (allumé ou éteint) quand ASE a une valeur. */
    private static function take_ase_privacy(array $ase, array $own): array {
        foreach (['obfuscate_author_slugs' => 'hide_author_slugs', 'obfuscate_email_address' => 'email_shortcode'] as $from => $to) {
            if (array_key_exists($from, $ase)) {
                $own[$to] = !empty($ase[$from]);
            }
        }
        return $own;
    }

    /** Sites migrés avant l'arrivée des fonctions auteurs / emails : une reprise de plus. */
    private static function migrate_privacy_once(): void {
        if (get_option(self::PRIVACY_MIGRATED_OPTION)) {
            return;
        }
        $own = self::take_ase_privacy(self::ase(), self::own());
        if ($own !== self::own()) {
            update_option('werocket_security_settings', $own);
        }
        update_option(self::PRIVACY_MIGRATED_OPTION, time(), false);
    }

    // ── Capacités pour les agents (Abilities API, WordPress 6.9+) ────────

    public function register_ability_category(): void {
        if (function_exists('wp_register_ability_category')) {
            wp_register_ability_category('werocket-tools', [
                'label'       => 'WeRocket Tools',
                'description' => 'Outils de l\'agence Werocket.',
            ]);
        }
    }

    public function register_abilities(): void {
        if (!function_exists('wp_register_ability')) {
            return;
        }
        $output = [
            'type'       => 'object',
            'properties' => [
                'login_url'  => ['type' => 'string', 'description' => 'Adresse complète de la page de connexion.'],
                'slug'       => ['type' => 'string'],
                'managed_by' => ['type' => 'string', 'enum' => ['werocket', 'ase', 'none']],
            ],
        ];
        $admin = static fn (): bool => current_user_can('manage_options');
        wp_register_ability('werocket-tools/get-login-url', [
            'label'               => 'Lire l\'adresse de connexion',
            'description'         => 'Renvoie l\'adresse de la page de connexion de ce site et l\'outil qui la gère (WeRocket Tools ou, pendant la transition, Admin and Site Enhancements).',
            'category'            => 'werocket-tools',
            'output_schema'       => $output,
            'execute_callback'    => static fn (): array => self::login_info(),
            'permission_callback' => $admin,
            'meta'                => ['show_in_rest' => true, 'mcp' => ['public' => true], 'annotations' => ['readonly' => true, 'destructive' => false, 'idempotent' => true]],
        ]);
        wp_register_ability('werocket-tools/regenerate-login-url', [
            'label'               => 'Générer une nouvelle adresse de connexion',
            'description'         => 'Remplace l\'adresse de connexion par une chaîne aléatoire de 16 caractères et renvoie la nouvelle adresse. L\'ancienne cesse aussitôt de fonctionner : transmettre la nouvelle aux personnes concernées.',
            'category'            => 'werocket-tools',
            'output_schema'       => $output,
            'execute_callback'    => static fn (): array => self::regenerate(),
            'permission_callback' => $admin,
            'meta'                => ['show_in_rest' => true, 'mcp' => ['public' => true], 'annotations' => ['readonly' => false, 'destructive' => false, 'idempotent' => false]],
        ]);
    }
}
