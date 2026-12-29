<?php
/**
 * Range, renomme et sépare les menus de l'admin, et en cache certains.
 *
 * Cacher un menu est du rangement, pas de la sécurité : la page reste ouverte
 * à qui en a le droit et en connaît l'adresse. Le menu n'est donc retiré qu'à
 * l'affichage (admin_head), après les contrôles d'accès de WordPress.
 */

namespace WeRocket\Tools\Modules\Administration;

use WeRocket\Tools\Modules\Security\SecurityModule;

class MenuOrganizer {

    public const OWN_SLUG    = 'werocket-tools';
    public const ASE_FEATURE = 'customize_admin_menu';
    private const MIGRATED_OPTION = 'werocket_admin_menu_migrated';

    /** Menus dans l'ordre d'origine, avec leur vrai nom. */
    private array $original = [];

    private array $items = [];

    /** @var callable():bool */
    private $sees_hidden;

    public function watch(): void {
        add_action('admin_menu', [$this, 'capture'], PHP_INT_MAX - 1);
        add_action('admin_head', [$this, 'copy_from_ase'], 1);
        add_action('admin_head', [$this, 'print_for_settings'], 2);
    }

    /**
     * @param array<int, array{type:string, slug:string, title:string, hidden:bool}> $items
     * @param callable():bool $sees_hidden Le compte connecté voit-il les menus cachés ?
     */
    public function apply(array $items, callable $sees_hidden): void {
        $this->items = $items;
        $this->sees_hidden = $sees_hidden;
        add_action('admin_menu', [$this, 'rename_and_separate'], PHP_INT_MAX);
        add_filter('custom_menu_order', '__return_true', PHP_INT_MAX);
        add_filter('menu_order', [$this, 'order'], PHP_INT_MAX);
        add_action('admin_head', [$this, 'hide'], 3);
    }

    // ── Lecture du menu ──────────────────────────────────────────────────

    private static function is_separator(array $item): bool {
        return str_contains((string) ($item[4] ?? ''), 'wp-menu-separator');
    }

    /** Nom sans la pastille de compteur (« Commentaires <span>3</span> »). */
    private static function label(string $title): string {
        return trim(html_entity_decode(wp_strip_all_tags(explode('<', $title, 2)[0]), ENT_QUOTES, 'UTF-8'));
    }

    public function capture(): void {
        global $menu;
        $list = is_array($menu) ? $menu : [];
        ksort($list, SORT_NUMERIC);
        $this->original = [];
        foreach ($list as $item) {
            if (self::is_separator($item)) {
                $this->original[] = ['type' => 'separator', 'slug' => '', 'name' => '', 'dom_id' => '', 'icon' => ''];
                continue;
            }
            $name = self::label((string) $item[0]);
            // Déclaré mais jamais affiché à ce compte (ex. l'ancien menu « Liens »).
            if ($name === '' || !current_user_can((string) $item[1])) {
                continue;
            }
            $this->original[] = [
                'type'   => 'item',
                'slug'   => (string) $item[2],
                'name'   => $name,
                'dom_id' => preg_replace('|[^a-zA-Z0-9_:.]|', '-', (string) ($item[5] ?? '')),
                'icon'   => self::icon((string) ($item[6] ?? '')),
            ];
        }
    }

    /** Classe Dashicons ou image ; tout le reste laisse l'écran de réglages mettre une icône neutre. */
    private static function icon(string $icon): string {
        if (preg_match('/^dashicons-[a-z0-9-]+$/', $icon) || str_starts_with($icon, 'data:image/svg+xml;base64,')) {
            return $icon;
        }
        return preg_match('#^https?://#', $icon) ? esc_url_raw($icon) : '';
    }

    /** Liste des menus pour l'écran de réglages : elle n'existe que dans une page de l'admin, pas dans l'API REST. */
    public function print_for_settings(): void {
        if (($_GET['page'] ?? '') !== self::OWN_SLUG || !current_user_can('manage_options')) {
            return;
        }
        printf(
            "<script>window.werocketAdminMenu = %s;</script>\n",
            wp_json_encode($this->original, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE)
        );
    }

    // ── Application ──────────────────────────────────────────────────────

    public function rename_and_separate(): void {
        global $menu;
        if (!is_array($menu)) {
            return;
        }
        $titles = [];
        foreach ($this->items as $item) {
            if ($item['type'] === 'item' && $item['title'] !== '') {
                $titles[$item['slug']] = $item['title'];
            }
        }
        foreach ($menu as $key => $item) {
            if (self::is_separator($item)) {
                unset($menu[$key]); // remplacés par les nôtres
                continue;
            }
            $title = $titles[$item[2]] ?? '';
            if ($title !== '') {
                $badge = strstr((string) $item[0], '<');
                $menu[$key][0] = esc_html($title) . ($badge !== false ? ' ' . $badge : '');
            }
        }
        $count = count(array_filter($this->items, static fn ($i) => $i['type'] === 'separator'));
        for ($i = 0; $i < $count; $i++) {
            $menu[] = ['', 'read', 'separator-werocket-' . $i, '', 'wp-menu-separator'];
        }
    }

    /** Les menus inconnus (extension installée depuis) gardent leur ordre, à la fin. */
    public function order(array $order): array {
        $wanted = [];
        $separator = 0;
        foreach ($this->items as $item) {
            if ($item['type'] === 'separator') {
                $wanted[] = 'separator-werocket-' . $separator++;
                continue;
            }
            $wanted[] = $item['slug'];
            if ($item['slug'] === 'users.php') {
                $wanted[] = 'profile.php'; // « Comptes » devient « Profil » pour les non-administrateurs
            }
        }
        return array_values(array_unique(array_merge($wanted, $order)));
    }

    public function hide(): void {
        global $menu;
        $hidden = array_column(array_filter($this->items, static fn ($i) => $i['hidden']), 'slug');
        if (!$hidden || !is_array($menu) || ($this->sees_hidden)()) {
            return;
        }
        $separator = true; // retire aussi les séparateurs devenus inutiles (en tête ou doublés)
        $last = null;
        foreach ($menu as $key => $item) {
            if (self::is_separator($item)) {
                if ($separator) {
                    unset($menu[$key]);
                } else {
                    $last = $key;
                }
                $separator = true;
            } elseif (in_array($item[2], $hidden, true)) {
                unset($menu[$key]);
            } else {
                $separator = false;
            }
        }
        if ($separator && $last !== null) {
            unset($menu[$last]);
        }
    }

    // ── Reprise du menu d'ASE (une fois par site) ────────────────────────

    /**
     * Tant qu'ASE organise le menu, enregistre le résultat affiché (ordre, noms,
     * séparateurs) plutôt que ses réglages internes, dont le format change selon
     * ses versions.
     */
    public function copy_from_ase(): void {
        global $menu;
        if (get_option(self::MIGRATED_OPTION) || !SecurityModule::ase_handles(self::ASE_FEATURE)
            || !current_user_can('manage_options') || !is_array($menu) || is_network_admin() || is_user_admin()) {
            return;
        }
        $settings = get_option(AdministrationModule::OPTION, []);
        $settings = is_array($settings) ? $settings : [];
        if (empty($settings['menu_items'])) {
            $items = [];
            foreach ($menu as $item) {
                if (self::is_separator($item)) {
                    $items[] = ['type' => 'separator'];
                    continue;
                }
                $slug = (string) $item[2];
                $name = self::label((string) $item[0]);
                $items[] = [
                    'type'   => 'item',
                    'slug'   => $slug,
                    'title'  => $name === $this->true_name($slug) ? '' : $name,
                    'hidden' => (bool) preg_match('/(^|\s)hidden(\s|$)/', (string) ($item[4] ?? '')),
                ];
            }
            $settings['menu_items'] = AdministrationModule::sanitize_items($items);
            update_option(AdministrationModule::OPTION, $settings);
            AdministrationModule::activate();
        }
        update_option(self::MIGRATED_OPTION, time(), false);
    }

    /**
     * Nom d'origine d'un menu, ou '' s'il est incertain : ASE peut l'avoir déjà
     * changé quand on le lit. Dans le doute le nom affiché est enregistré, ce
     * qui ne change rien à l'écran.
     */
    private function true_name(string $slug): string {
        global $admin_page_hooks;
        foreach ($this->original as $item) {
            if ($item['slug'] !== $slug) {
                continue;
            }
            $registered = (string) ($admin_page_hooks[$slug] ?? '');
            // WordPress garde ici le nom donné par l'extension, mis au format d'une adresse.
            // Pour les menus de WordPress, il garde un mot fixe : on se fie au nom lu, sauf
            // pour les types de contenu, ceux qu'on renomme le plus.
            $is_core = str_contains($slug, '.php') && !str_starts_with($slug, 'edit.php');
            return $is_core || $registered === sanitize_title($item['name']) ? $item['name'] : '';
        }
        return '';
    }
}
