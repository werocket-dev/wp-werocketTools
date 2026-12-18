<?php
/**
 * Ordre des pages par glisser-déposer : sous-menu « Ordre » sous chaque type
 * choisi (Pages par défaut), liste triable par niveau, enregistrement dans
 * menu_order. Les listes de l'admin suivent cet ordre.
 */

namespace WeRocket\Tools\Modules\Content;

use WeRocket\Tools\Admin\ViteAssets;
use WP_Error;
use WP_REST_Request;

class PageOrder {

    private const SLUG = 'werocket-order';
    private const MAX_ITEMS = 1000;

    /** @param string[] $post_types */
    public function __construct(private array $post_types) {}

    public function register(): void {
        add_action('admin_menu', [$this, 'menu'], 99);
        add_action('admin_enqueue_scripts', [$this, 'enqueue']);
        add_action('rest_api_init', [$this, 'routes']);
        add_action('pre_get_posts', [$this, 'admin_list_order']);
        add_action('wp_insert_post', [$this, 'append_new'], 10, 3);
    }

    private static function cap(string $post_type): string {
        $type = get_post_type_object($post_type);
        return $type ? (string) $type->cap->edit_others_posts : 'do_not_allow';
    }

    private function enabled(string $post_type): bool {
        return in_array($post_type, $this->post_types, true) && post_type_exists($post_type);
    }

    public function menu(): void {
        foreach ($this->post_types as $post_type) {
            $type = get_post_type_object($post_type);
            if (!$type || !$type->show_ui) {
                continue;
            }
            $parent = $post_type === 'post' ? 'edit.php' : 'edit.php?post_type=' . $post_type;
            add_submenu_page($parent, __('Ordre', 'werocket-tools') . ' · ' . $type->labels->name, __('Ordre', 'werocket-tools'), self::cap($post_type), self::SLUG . '-' . $post_type, function () use ($post_type, $type) {
                printf(
                    '<div id="werocket-admin-root" data-rest-url="%s" data-nonce="%s" data-post-type="%s" data-label="%s" data-plugin-url="%s" data-version="%s"></div>',
                    esc_attr(rest_url('werocket/v1/')),
                    esc_attr(wp_create_nonce('wp_rest')),
                    esc_attr($post_type),
                    esc_attr($type->labels->name),
                    esc_attr(WEROCKET_TOOLS_PLUGIN_URL),
                    esc_attr(WEROCKET_TOOLS_VERSION)
                );
            });
        }
    }

    public function enqueue(string $hook): void {
        if (str_contains($hook, '_page_' . self::SLUG . '-')) {
            ViteAssets::enqueue_entry('admin/page-order.tsx', 'werocket-page-order');
        }
    }

    public function routes(): void {
        $permission = function (WP_REST_Request $request) {
            $post_type = (string) $request->get_param('post_type');
            if (!$this->enabled($post_type)) {
                return new WP_Error('werocket_order_type', __('Ce type de contenu n\'est pas triable.', 'werocket-tools'), ['status' => 400]);
            }
            return current_user_can(self::cap($post_type)) ?: new WP_Error('rest_forbidden', __('Permission refusée', 'werocket-tools'), ['status' => 403]);
        };
        register_rest_route('werocket/v1', '/content/order', [
            [
                'methods'             => 'GET',
                'callback'            => [$this, 'get_items'],
                'permission_callback' => $permission,
            ],
            [
                'methods'             => 'POST',
                'callback'            => [$this, 'save'],
                'permission_callback' => $permission,
            ],
        ]);
    }

    public function get_items(WP_REST_Request $request): array {
        $post_type = (string) $request->get_param('post_type');
        $posts = get_posts([
            'post_type'        => $post_type,
            'post_status'      => ['publish', 'future', 'draft', 'pending', 'private'],
            'posts_per_page'   => self::MAX_ITEMS,
            'orderby'          => ['menu_order' => 'ASC', 'title' => 'ASC'],
            'suppress_filters' => true,
        ]);
        $statuses = get_post_statuses();
        return [
            'hierarchical' => is_post_type_hierarchical($post_type),
            'items'        => array_map(static fn ($p) => [
                'id'     => (int) $p->ID,
                'parent' => (int) $p->post_parent,
                'title'  => html_entity_decode(get_the_title($p), ENT_QUOTES, 'UTF-8') ?: __('(sans titre)', 'werocket-tools'),
                'status' => $p->post_status === 'publish' ? '' : ($statuses[$p->post_status] ?? $p->post_status),
                'edit'   => (string) get_edit_post_link($p->ID, 'raw'),
                'view'   => (string) get_permalink($p),
            ], $posts),
        ];
    }

    /** Reçoit, pour un niveau (même parent), les identifiants dans le nouvel ordre. */
    public function save(WP_REST_Request $request) {
        $post_type = (string) $request->get_param('post_type');
        $parent = absint($request->get_param('parent'));
        $ids = array_values(array_unique(array_map('absint', (array) $request->get_param('ids'))));
        if (!$ids || count($ids) > self::MAX_ITEMS) {
            return new WP_Error('werocket_order_ids', __('Liste vide ou trop longue.', 'werocket-tools'), ['status' => 400]);
        }
        foreach ($ids as $id) {
            $post = get_post($id);
            // Uniquement des frères du bon type, modifiables par cette personne : le parent ne change jamais ici.
            if (!$post || $post->post_type !== $post_type || (int) $post->post_parent !== $parent || !current_user_can('edit_post', $id)) {
                return new WP_Error('werocket_order_item', __('Un élément ne peut pas être déplacé.', 'werocket-tools'), ['status' => 400]);
            }
        }
        global $wpdb;
        foreach ($ids as $position => $id) {
            $wpdb->update($wpdb->posts, ['menu_order' => $position], ['ID' => $id], ['%d'], ['%d']);
            clean_post_cache($id);
        }
        do_action('werocket_content_order_saved', $post_type, $parent, $ids);
        return ['saved' => count($ids)];
    }

    /** Listes de l'admin (Pages, etc.) dans l'ordre choisi, sauf tri demandé par l'utilisateur. */
    public function admin_list_order($query): void {
        global $pagenow;
        if (!is_admin() || $pagenow !== 'edit.php' || !$query->is_main_query() || isset($_GET['orderby'])) {
            return;
        }
        $post_type = (string) ($query->get('post_type') ?: 'post');
        if ($this->enabled($post_type)) {
            $query->set('orderby', 'menu_order title');
            $query->set('order', 'ASC');
        }
    }

    /** Un nouveau contenu se place à la fin. */
    public function append_new(int $post_id, $post, bool $update): void {
        if ($update || !$this->enabled($post->post_type) || (int) $post->menu_order !== 0 || wp_is_post_revision($post_id)) {
            return;
        }
        global $wpdb;
        $max = (int) $wpdb->get_var($wpdb->prepare(
            "SELECT MAX(menu_order) FROM {$wpdb->posts} WHERE post_type = %s AND post_parent = %d AND ID <> %d",
            $post->post_type, (int) $post->post_parent, $post_id
        ));
        if ($max > 0) {
            $wpdb->update($wpdb->posts, ['menu_order' => $max + 1], ['ID' => $post_id], ['%d'], ['%d']);
            clean_post_cache($post_id);
        }
    }
}
