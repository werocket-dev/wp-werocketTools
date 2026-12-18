<?php
/**
 * Lien « Dupliquer » sur les pages, articles et contenus personnalisés :
 * crée une copie en brouillon (contenu, réglages, mise en page Breakdance,
 * catégories, image à la une). Réservé aux administrateurs et éditeurs.
 */

namespace WeRocket\Tools\Modules\Content;

use WP_Admin_Bar;
use WP_Post;

class Duplicator {

    public const ACTION = 'werocket_duplicate';

    /** Types jamais proposés. */
    private const EXCLUDED_TYPES = ['attachment', 'revision', 'nav_menu_item', 'customize_changeset', 'oembed_cache', 'user_request', 'wp_navigation', 'shop_order', 'shop_order_refund', 'shop_subscription'];

    /** Métadonnées propres à l'original (verrou d'édition, anciennes adresses) ou caches qui pointeraient vers ses fichiers. */
    private const EXCLUDED_META = ['_edit_lock', '_edit_last', '_wp_old_slug', '_wp_old_date', '_wp_trash_meta_status', '_wp_trash_meta_time', '_wp_desired_post_slug', '_encloseme', '_pingme'];

    public function register(): void {
        add_filter('post_row_actions', [$this, 'row_action'], 10, 2);
        add_filter('page_row_actions', [$this, 'row_action'], 10, 2);
        add_action('admin_bar_menu', [$this, 'admin_bar'], 81);
        add_action('admin_post_' . self::ACTION, [$this, 'handle']);
        add_action('admin_notices', [$this, 'notice']);
    }

    public static function can_duplicate(WP_Post $post): bool {
        if (in_array($post->post_type, self::EXCLUDED_TYPES, true) || $post->post_status === 'trash') {
            return false;
        }
        $type = get_post_type_object($post->post_type);
        if (!$type || !$type->show_ui) {
            return false;
        }
        // Éditeur ou administrateur : peut modifier les contenus des autres et celui-ci.
        return current_user_can($type->cap->edit_others_posts) && current_user_can('edit_post', $post->ID);
    }

    private static function url(int $post_id): string {
        return wp_nonce_url(admin_url('admin-post.php?action=' . self::ACTION . '&post=' . $post_id), self::ACTION . '_' . $post_id);
    }

    public function row_action(array $actions, WP_Post $post): array {
        if (self::can_duplicate($post)) {
            $actions['werocket_duplicate'] = sprintf(
                '<a href="%s" aria-label="%s">%s</a>',
                esc_url(self::url($post->ID)),
                /* translators: %s: titre */
                esc_attr(sprintf(__('Dupliquer « %s »', 'werocket-tools'), get_the_title($post))),
                esc_html__('Dupliquer', 'werocket-tools')
            );
        }
        return $actions;
    }

    /** Dans la barre d'admin, sur la page vue ou en cours de modification. */
    public function admin_bar(WP_Admin_Bar $bar): void {
        $post = null;
        if (is_admin()) {
            $screen = function_exists('get_current_screen') ? get_current_screen() : null;
            if ($screen && $screen->base === 'post' && isset($_GET['post'])) {
                $post = get_post(absint($_GET['post']));
            }
        } elseif (is_singular()) {
            $post = get_queried_object();
        }
        if ($post instanceof WP_Post && self::can_duplicate($post)) {
            $bar->add_node([
                'id'    => 'werocket-duplicate',
                'title' => __('Dupliquer', 'werocket-tools'),
                'href'  => self::url($post->ID),
            ]);
        }
    }

    public function handle(): void {
        $id = absint($_GET['post'] ?? 0);
        check_admin_referer(self::ACTION . '_' . $id);
        $post = get_post($id);
        if (!$post || !self::can_duplicate($post)) {
            wp_die(esc_html__('Vous n\'avez pas le droit de dupliquer ce contenu.', 'werocket-tools'), '', ['response' => 403]);
        }
        $new_id = self::duplicate($post);
        if (is_wp_error($new_id)) {
            wp_die(esc_html($new_id->get_error_message()));
        }
        $back = $post->post_type === 'post' ? admin_url('edit.php') : admin_url('edit.php?post_type=' . $post->post_type);
        wp_safe_redirect(add_query_arg('werocket_duplicated', $new_id, $back));
        exit;
    }

    /** @return int|\WP_Error */
    public static function duplicate(WP_Post $post) {
        $new_id = wp_insert_post(wp_slash([
            'post_type'      => $post->post_type,
            'post_status'    => 'draft',
            /* translators: %s: titre d'origine */
            'post_title'     => sprintf(__('%s (copie)', 'werocket-tools'), $post->post_title),
            'post_content'   => $post->post_content,
            'post_excerpt'   => $post->post_excerpt,
            'post_parent'    => $post->post_parent,
            'menu_order'     => $post->menu_order,
            'post_password'  => $post->post_password,
            'comment_status' => $post->comment_status,
            'ping_status'    => $post->ping_status,
            'post_author'    => get_current_user_id(),
            'post_mime_type' => $post->post_mime_type,
        ]), true);
        if (is_wp_error($new_id)) {
            return $new_id;
        }

        foreach (get_object_taxonomies($post->post_type) as $taxonomy) {
            $terms = wp_get_object_terms($post->ID, $taxonomy, ['fields' => 'ids']);
            if (!is_wp_error($terms) && $terms) {
                wp_set_object_terms($new_id, $terms, $taxonomy);
            }
        }

        foreach (get_post_meta($post->ID) as $key => $values) {
            if (in_array($key, self::EXCLUDED_META, true) || preg_match('/^_breakdance_.*cache/i', $key)) {
                continue;
            }
            foreach ($values as $value) {
                // wp_slash : add_post_meta retire une couche d'antislashs (JSON de Breakdance).
                add_post_meta($new_id, $key, wp_slash(maybe_unserialize($value)));
            }
        }

        do_action('werocket_post_duplicated', $new_id, $post->ID);
        return $new_id;
    }

    public function notice(): void {
        $id = absint($_GET['werocket_duplicated'] ?? 0);
        $post = $id ? get_post($id) : null;
        if (!$post || !current_user_can('edit_post', $id)) {
            return;
        }
        printf(
            '<div class="notice notice-success is-dismissible"><p>%s <a href="%s">%s</a></p></div>',
            /* translators: %s: titre de la copie */
            esc_html(sprintf(__('Copie créée en brouillon : « %s ».', 'werocket-tools'), get_the_title($post))),
            esc_url((string) get_edit_post_link($id)),
            esc_html__('Modifier la copie', 'werocket-tools')
        );
    }
}
