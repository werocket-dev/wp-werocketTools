<?php
/**
 * Module « Page de connexion » : habille wp-login.php (logo de la société,
 * image de couverture, couleurs du bouton).
 *
 * Ces réglages vivaient dans Infos société (clés login_*). Ils sont recopiés
 * une fois dans l'option propre au module, et le module est activé sur les
 * sites où la personnalisation l'était : rien ne change pour eux.
 */

namespace WeRocket\Tools\Modules\LoginPage;

use WeRocket\Tools\Modules\AbstractModule;

class LoginPageModule extends AbstractModule {

    protected string $id = 'login_page';
    protected string $name = 'Page de connexion';
    protected string $description = 'Habille la page de connexion à l\'administration : logo de la société, image de couverture, couleurs du bouton.';
    protected string $icon = '<svg class="w-6 h-6 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg>';
    protected string $option_key = 'werocket_login_page_settings';

    private const COMPANY_OPTION   = 'werocket_company_info_settings';
    private const PLUGIN_OPTION    = 'werocket_tools_options';
    private const MIGRATED_OPTION  = 'werocket_login_page_migrated';
    private const LEGACY_KEYS      = [
        'login_show_logo', 'login_cover_id', 'login_logo_size',
        'login_button_bg_color', 'login_button_text_color',
    ];

    public function __construct() {
        // Avant init_active_modules() : l'activation éventuelle est prise en compte dès cette requête.
        self::migrate_from_company_info();
    }

    public function init(): void {
        new LoginCustomizer(fn(): array => $this->customizer_settings());
    }

    public function render_settings(): void {}

    protected function get_default_settings(): array {
        return [
            'login_show_logo'         => true,
            'login_cover_id'          => 0,    // image de la colonne de droite
            'login_logo_size'         => 64,   // hauteur du logo en px (32–160)
            'login_button_bg_color'   => '',   // '' = couleur WordPress
            'login_button_text_color' => '',
        ];
    }

    protected function sanitize_settings(array $data): array {
        return [
            'login_show_logo'         => !array_key_exists('login_show_logo', $data) || !empty($data['login_show_logo']),
            'login_cover_id'          => absint($data['login_cover_id'] ?? 0),
            'login_logo_size'         => max(32, min(160, absint($data['login_logo_size'] ?? 64))),
            'login_button_bg_color'   => self::sanitize_hex_color($data['login_button_bg_color'] ?? ''),
            'login_button_text_color' => self::sanitize_hex_color($data['login_button_text_color'] ?? ''),
        ];
    }

    /** Pour l'écran de réglages : image de couverture et logo résolus (lecture seule). */
    public function get_admin_settings(): array {
        $company = $this->company();
        return $this->get_settings() + [
            'login_cover_url' => self::attachment_url((int) ($this->get_settings()['login_cover_id'] ?? 0)),
            'logo_url'        => self::attachment_url((int) ($company['logo_id'] ?? 0)),
            'company_name'    => (string) (($company['commercial_name'] ?? '') ?: ($company['name'] ?? '')),
        ];
    }

    /** Réglages au format attendu par LoginCustomizer (ex-réglages d'Infos société). */
    private function customizer_settings(): array {
        $company  = $this->company();
        $settings = $this->get_settings();
        return $settings + [
            'login_enabled'   => true,
            'login_cover_url' => self::attachment_url((int) ($settings['login_cover_id'] ?? 0)),
            'logo_url'        => self::attachment_url((int) ($company['logo_id'] ?? 0)),
            'name'            => (string) ($company['name'] ?? ''),
            'commercial_name' => (string) ($company['commercial_name'] ?? ''),
        ];
    }

    private function company(): array {
        $company = get_option(self::COMPANY_OPTION, []);
        return is_array($company) ? $company : [];
    }

    private static function attachment_url(int $id): string {
        $url = $id > 0 ? wp_get_attachment_image_url($id, 'full') : false;
        return is_string($url) ? $url : '';
    }

    private static function migrate_from_company_info(): void {
        if (get_option(self::MIGRATED_OPTION)) {
            return;
        }
        $company = get_option(self::COMPANY_OPTION, []);
        if (is_array($company)) {
            $legacy = array_intersect_key($company, array_flip(self::LEGACY_KEYS));
            if ($legacy !== [] && get_option('werocket_login_page_settings') === false) {
                update_option('werocket_login_page_settings', $legacy);
            }
            if (!empty($company['login_enabled'])) {
                $options = get_option(self::PLUGIN_OPTION, []);
                $options = is_array($options) ? $options : [];
                $options['active_modules']['login_page'] = true;
                update_option(self::PLUGIN_OPTION, $options);
            }
        }
        update_option(self::MIGRATED_OPTION, time(), false);
    }
}
