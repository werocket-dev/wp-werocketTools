<?php
/**
 * Module « Administration » : organisation du menu de WordPress et confort de
 * l'admin (reprend ces fonctions d'Admin and Site Enhancements).
 *
 * Tant qu'ASE gère encore une fonction, l'équivalent ici reste en veille.
 */

namespace WeRocket\Tools\Modules\Administration;

use WeRocket\Tools\Modules\AbstractModule;
use WeRocket\Tools\Modules\Security\SecurityModule;

class AdministrationModule extends AbstractModule {

    protected string $id = 'administration';
    protected string $name = 'Administration';
    protected string $description = 'Le menu de WordPress et le confort de l\'admin, pour vous et votre client.';
    protected string $icon = '';
    protected string $option_key = self::OPTION;

    public const OPTION = 'werocket_administration_settings';
    private const MIGRATED_OPTION = 'werocket_administration_migrated';
    private const AGENCY_DOMAIN = '@werocket.fr';
    private const MAX_ITEMS = 200;

    /** Interrupteur ici => fonction équivalente d'ASE. */
    private const ASE_FEATURES = [
        'notices_drawer'       => 'hide_admin_notices',
        'hide_admin_bar'       => 'hide_admin_bar',
        'taxonomy_filters'     => 'show_custom_taxonomy_filters',
        'media_infinite'       => 'media_library_infinite_scrolling',
        'login_menu_items'     => 'enable_login_logout_menu',
    ];

    private MenuOrganizer $menu;

    public function __construct() {
        self::migrate_from_ase();
        $this->menu = new MenuOrganizer();
        // Même module éteint : l'écran de réglages a besoin de la liste des menus.
        $this->menu->watch();
    }

    public function init(): void {
        $s = $this->get_settings();
        if ($s['menu_items'] && !SecurityModule::ase_handles(MenuOrganizer::ASE_FEATURE)) {
            $this->menu->apply($s['menu_items'], fn (): bool => $this->is_agency_user());
        }
        if ($this->runs('notices_drawer', $s)) {
            (new NoticesDrawer())->register();
        }
        if ($this->runs('hide_admin_bar', $s)) {
            // N'agit que sur le site : dans l'admin, WordPress affiche toujours la barre.
            add_filter('show_admin_bar', static fn ($show) => $show && current_user_can('edit_others_posts'), 1000);
        }
        if ($this->runs('taxonomy_filters', $s)) {
            add_action('restrict_manage_posts', [$this, 'taxonomy_filters'], 20);
        }
        if ($this->runs('media_infinite', $s)) {
            add_filter('media_library_infinite_scrolling', '__return_true');
        }
        if ($this->runs('login_menu_items', $s)) {
            (new LoginMenuItems())->register();
        }
    }

    private function runs(string $key, array $settings): bool {
        return !empty($settings[$key]) && !self::ase_runs($key);
    }

    private static function ase_runs(string $key): bool {
        // Dans ASE, le défilement dépend aussi d'un interrupteur parent.
        if ($key === 'media_infinite' && !SecurityModule::ase_handles('various_admin_ui_enhancements')) {
            return false;
        }
        return SecurityModule::ase_handles(self::ASE_FEATURES[$key]);
    }

    public function render_settings(): void {}

    protected function get_default_settings(): array {
        return [
            'menu_items'           => [], // vide = menu de WordPress inchangé
            'agency_users'         => [],
            'notices_drawer'       => true,
            'hide_admin_bar'       => true,
            'taxonomy_filters'     => true,
            'media_infinite'       => true,
            'login_menu_items'     => false,
        ];
    }

    protected function sanitize_settings(array $data): array {
        $out = [
            'menu_items'   => self::sanitize_items((array) ($data['menu_items'] ?? [])),
            'agency_users' => array_values(array_unique(array_filter(array_map('absint', (array) ($data['agency_users'] ?? []))))),
        ];
        foreach (array_keys(self::ASE_FEATURES) as $key) {
            $out[$key] = !empty($data[$key]);
        }
        return $out;
    }

    /** @return array<int, array{type:string, slug:string, title:string, hidden:bool}> */
    public static function sanitize_items(array $items): array {
        $out = [];
        $seen = [];
        foreach (array_slice($items, 0, self::MAX_ITEMS) as $item) {
            if (!is_array($item)) {
                continue;
            }
            if (($item['type'] ?? '') === 'separator') {
                $out[] = ['type' => 'separator', 'slug' => '', 'title' => '', 'hidden' => false];
                continue;
            }
            // Pas de sanitize_text_field() : il retire les « %xx » que contiennent certaines adresses de menu.
            $slug = substr(trim(wp_strip_all_tags((string) ($item['slug'] ?? ''))), 0, 250);
            if ($slug === '' || isset($seen[$slug])) {
                continue;
            }
            $seen[$slug] = true;
            $out[] = [
                'type'   => 'item',
                'slug'   => $slug,
                'title'  => mb_substr(sanitize_text_field((string) ($item['title'] ?? '')), 0, 60),
                // La page qui permet de tout rétablir reste toujours visible.
                'hidden' => !empty($item['hidden']) && $slug !== MenuOrganizer::OWN_SLUG,
            ];
        }
        return $out;
    }

    public function get_admin_settings(): array {
        $admins = [];
        foreach (get_users(['role' => 'administrator', 'number' => 100, 'orderby' => 'display_name']) as $user) {
            $admins[] = [
                'id'    => (int) $user->ID,
                'name'  => $user->display_name,
                'email' => $user->user_email,
                'auto'  => self::has_agency_email($user->user_email),
            ];
        }
        $ase = [];
        foreach (array_keys(self::ASE_FEATURES) as $key) {
            $ase[$key] = self::ase_runs($key);
        }
        return $this->get_settings() + [
            'administrators' => $admins,
            'ase_menu'       => SecurityModule::ase_handles(MenuOrganizer::ASE_FEATURE),
            'ase'            => $ase,
        ];
    }

    // ── Comptes de l'agence : ils continuent de voir les menus cachés ────

    private static function has_agency_email(string $email): bool {
        return str_ends_with(strtolower($email), self::AGENCY_DOMAIN);
    }

    private function is_agency_user(): bool {
        $user = wp_get_current_user();
        return $user->exists()
            && (self::has_agency_email($user->user_email) || in_array((int) $user->ID, array_map('intval', $this->get_settings()['agency_users']), true));
    }

    // ── Confort ──────────────────────────────────────────────────────────

    /** Une liste déroulante par taxonomie, sauf celles que WordPress ou WooCommerce affichent déjà. */
    public function taxonomy_filters(string $post_type): void {
        foreach (get_object_taxonomies($post_type, 'objects') as $taxonomy) {
            if (!$taxonomy->show_ui || !$taxonomy->query_var || in_array($taxonomy->name, ['category', 'post_format', 'product_cat', 'product_type', 'product_visibility', 'product_brand'], true)) {
                continue;
            }
            if (!get_terms(['taxonomy' => $taxonomy->name, 'hide_empty' => true, 'number' => 1, 'fields' => 'ids'])) {
                continue;
            }
            $id = 'werocket-filter-' . $taxonomy->name;
            printf('<label class="screen-reader-text" for="%s">%s</label>', esc_attr($id), esc_html($taxonomy->labels->name));
            wp_dropdown_categories([
                'taxonomy'          => $taxonomy->name,
                'name'              => $taxonomy->query_var,
                'id'                => $id,
                'value_field'       => 'slug',
                'selected'          => (string) get_query_var($taxonomy->query_var),
                'show_option_none'  => $taxonomy->labels->all_items,
                'option_none_value' => '',
                'hierarchical'      => $taxonomy->hierarchical,
                'orderby'           => 'name',
                'hide_empty'        => true,
            ]);
        }
    }

    // ── Reprise des réglages d'ASE (une fois par site) ───────────────────

    /** Le menu lui-même est repris par MenuOrganizer, à partir de ce qu'ASE affiche. */
    private static function migrate_from_ase(): void {
        if (get_option(self::MIGRATED_OPTION) || !SecurityModule::ase_active()) {
            return;
        }
        $own = get_option(self::OPTION, []);
        $own = is_array($own) ? $own : [];
        $any = false;
        foreach (array_keys(self::ASE_FEATURES) as $key) {
            $own[$key] = self::ase_runs($key);
            $any = $any || $own[$key];
        }
        update_option(self::OPTION, $own);
        if ($any) {
            self::activate();
        }
        update_option(self::MIGRATED_OPTION, time(), false);
    }

    public static function activate(): void {
        $options = get_option('werocket_tools_options', []);
        $options = is_array($options) ? $options : [];
        $options['active_modules']['administration'] = true;
        update_option('werocket_tools_options', $options);
    }
}
