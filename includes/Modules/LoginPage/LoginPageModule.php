<?php
/**
 * Module « Page de connexion » : habille wp-login.php (logo, image, couleurs
 * du bouton), en deux mises en page : formulaire + image sur la moitié droite
 * (« split »), ou carte blanche centrée sur une image plein écran (« card »).
 *
 * Ces réglages vivaient dans Infos société (clés login_*). Ils sont recopiés
 * une fois dans l'option propre au module, et le module est activé sur les
 * sites où la personnalisation l'était : rien ne change pour eux.
 *
 * Remplace aussi le personnalisateur d'Admin and Site Enhancements Pro : ses
 * réglages sont recopiés une fois (carte centrée, fond, logo, bouton, éléments
 * masqués) et ce module reste en veille tant qu'ASE habille encore la page.
 */

namespace WeRocket\Tools\Modules\LoginPage;

use WeRocket\Tools\Modules\AbstractModule;
use WeRocket\Tools\Modules\Security\SecurityModule;

class LoginPageModule extends AbstractModule {

    protected string $id = 'login_page';
    protected string $name = 'Page de connexion';
    protected string $description = 'Habille la page de connexion à l\'administration : logo, image de fond, couleurs du bouton.';
    protected string $icon = '<svg class="w-6 h-6 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg>';
    protected string $option_key = 'werocket_login_page_settings';

    private const COMPANY_OPTION   = 'werocket_company_info_settings';
    private const PLUGIN_OPTION    = 'werocket_tools_options';
    private const MIGRATED_OPTION  = 'werocket_login_page_migrated';
    private const ASE_OPTION       = 'admin_site_enhancements';
    private const ASE_MIGRATED     = 'werocket_login_page_ase_migrated';
    private const LAYOUTS          = ['split', 'card'];
    private const LEGACY_KEYS      = [
        'login_show_logo', 'login_cover_id', 'login_logo_size',
        'login_button_bg_color', 'login_button_text_color',
    ];

    public function __construct() {
        // Avant init_active_modules() : l'activation éventuelle est prise en compte dès cette requête.
        self::migrate_from_company_info();
        self::migrate_from_ase();
    }

    public function init(): void {
        if (!SecurityModule::ase_handles('login_page_customizer')) {
            new LoginCustomizer(fn(): array => $this->customizer_settings());
        }
    }

    public function render_settings(): void {}

    protected function get_default_settings(): array {
        return [
            'login_layout'            => 'split', // split | card
            'login_show_logo'         => true,
            'login_logo_id'           => 0,    // 0 = logo d'Infos société
            'login_cover_id'          => 0,    // image de droite (split) ou de fond (card)
            'login_background_color'  => '',   // fond sans image, mise en page card
            'login_logo_size'         => 64,   // hauteur du logo en px (32–160)
            'login_button_bg_color'   => '',   // '' = couleur WordPress
            'login_button_text_color' => '',
            'login_hide_remember'     => false,
            'login_hide_back_link'    => false,
        ];
    }

    protected function sanitize_settings(array $data): array {
        return [
            'login_layout'            => in_array($data['login_layout'] ?? '', self::LAYOUTS, true) ? $data['login_layout'] : 'split',
            'login_show_logo'         => !array_key_exists('login_show_logo', $data) || !empty($data['login_show_logo']),
            'login_logo_id'           => absint($data['login_logo_id'] ?? 0),
            'login_cover_id'          => absint($data['login_cover_id'] ?? 0),
            'login_background_color'  => self::sanitize_hex_color($data['login_background_color'] ?? ''),
            'login_logo_size'         => max(32, min(160, absint($data['login_logo_size'] ?? 64))),
            'login_button_bg_color'   => self::sanitize_hex_color($data['login_button_bg_color'] ?? ''),
            'login_button_text_color' => self::sanitize_hex_color($data['login_button_text_color'] ?? ''),
            'login_hide_remember'     => !empty($data['login_hide_remember']),
            'login_hide_back_link'    => !empty($data['login_hide_back_link']),
        ];
    }

    /** Pour l'écran de réglages : image de couverture et logo résolus (lecture seule). */
    public function get_admin_settings(): array {
        $company  = $this->company();
        $settings = $this->get_settings();
        return $settings + [
            'login_cover_url'  => self::attachment_url((int) ($settings['login_cover_id'] ?? 0)),
            'login_logo_url'   => self::attachment_url((int) ($settings['login_logo_id'] ?? 0)),
            'logo_url'         => self::attachment_url((int) ($company['logo_id'] ?? 0)),
            'company_name'     => (string) (($company['commercial_name'] ?? '') ?: ($company['name'] ?? '')),
            'ase_customizer'   => SecurityModule::ase_handles('login_page_customizer'),
        ];
    }

    /** Réglages au format attendu par LoginCustomizer (ex-réglages d'Infos société). */
    private function customizer_settings(): array {
        $company  = $this->company();
        $settings = $this->get_settings();
        return $settings + [
            'login_enabled'   => true,
            'login_cover_url' => self::attachment_url((int) ($settings['login_cover_id'] ?? 0)),
            'logo_url'        => self::attachment_url((int) ($settings['login_logo_id'] ?? 0))
                ?: self::attachment_url((int) ($company['logo_id'] ?? 0)),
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

    /**
     * Reprise du personnalisateur d'ASE Pro (une fois par site, s'il était allumé).
     * Le CSS personnalisé d'ASE n'est pas repris : la mise en page « card »
     * reproduit celui du site modèle.
     */
    private static function migrate_from_ase(): void {
        if (get_option(self::ASE_MIGRATED) || !SecurityModule::ase_active()) {
            return;
        }
        $ase = get_option(self::ASE_OPTION, []);
        if (is_array($ase) && !empty($ase['login_page_customizer'])) {
            $own = get_option('werocket_login_page_settings', []);
            $own = is_array($own) ? $own : [];
            $own['login_layout'] = 'card';
            $background = ($ase['login_page_background'] ?? '') === 'image'
                ? self::attachment_id_from_path((string) ($ase['login_page_background_image'] ?? ''))
                : 0;
            $own['login_cover_id'] = $background;
            if (($ase['login_page_background'] ?? '') === 'color') {
                $own['login_background_color'] = self::sanitize_hex_color((string) ($ase['login_page_background_color'] ?? ''));
            }
            if (($ase['login_page_logo_image_type'] ?? '') === 'custom') {
                $logo = absint($ase['login_page_logo_image_attachment_id'] ?? 0)
                    ?: self::attachment_id_from_path((string) ($ase['login_page_logo_image'] ?? ''));
                if ($logo > 0) {
                    $own['login_logo_id'] = $logo;
                    $own['login_show_logo'] = true;
                }
                $height = absint($ase['login_page_logo_image_height'] ?? 0);
                if ($height > 0) {
                    $own['login_logo_size'] = max(32, min(160, $height));
                }
            }
            $button = self::sanitize_hex_color((string) ($ase['login_page_login_button_color'] ?? ''));
            if ($button !== '') {
                $own['login_button_bg_color'] = $button;
                $own['login_button_text_color'] = self::readable_on($button);
            }
            $own['login_hide_remember'] = !empty($ase['login_page_hide_remember_me']);
            $own['login_hide_back_link'] = !empty($ase['login_page_hide_homepage_link']);
            update_option('werocket_login_page_settings', $own);

            $options = get_option(self::PLUGIN_OPTION, []);
            $options = is_array($options) ? $options : [];
            $options['active_modules']['login_page'] = true;
            update_option(self::PLUGIN_OPTION, $options);
        }
        update_option(self::ASE_MIGRATED, time(), false);
    }

    /** ASE stocke les images en chemin relatif à wp-content (« /uploads/2026/12/x.svg »). */
    private static function attachment_id_from_path(string $path): int {
        if ($path === '') {
            return 0;
        }
        $url = preg_match('#^https?://#', $path) ? $path : content_url($path);
        return (int) attachment_url_to_postid($url);
    }

    /** Texte noir ou blanc, le plus lisible sur la couleur donnée. */
    private static function readable_on(string $hex): string {
        $hex = ltrim($hex, '#');
        if (strlen($hex) === 3) {
            $hex = $hex[0] . $hex[0] . $hex[1] . $hex[1] . $hex[2] . $hex[2];
        }
        [$r, $g, $b] = array_map('hexdec', str_split(substr($hex, 0, 6), 2));
        return (0.299 * $r + 0.587 * $g + 0.114 * $b) > 150 ? '#111827' : '#FFFFFF';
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
