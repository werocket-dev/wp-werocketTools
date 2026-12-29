<?php
/**
 * Liens « Connexion / Déconnexion » à ajouter dans les menus du site
 * (Apparence → Menus). Mêmes adresses internes qu'Admin and Site Enhancements :
 * un lien déjà posé dans un menu continue de fonctionner.
 */

namespace WeRocket\Tools\Modules\Administration;

class LoginMenuItems {

    private const LOGIN  = '#asenha-login';
    private const LOGOUT = '#asenha-logout';
    private const BOTH   = '#asenha-login-logout';

    public function register(): void {
        add_action('admin_head-nav-menus.php', [$this, 'meta_box']);
        add_filter('wp_nav_menu_objects', [$this, 'resolve']);
    }

    public function meta_box(): void {
        add_meta_box('werocket-login-items', __('Connexion / Déconnexion', 'werocket-tools'), [$this, 'render_meta_box'], 'nav-menus', 'side', 'low');
    }

    public function render_meta_box(): void {
        $choices = [
            self::BOTH   => __('Connexion / Déconnexion', 'werocket-tools'),
            self::LOGIN  => __('Connexion', 'werocket-tools'),
            self::LOGOUT => __('Déconnexion', 'werocket-tools'),
        ];
        echo '<div id="posttype-werocket-login" class="posttypediv"><div class="tabs-panel tabs-panel-active"><ul class="categorychecklist form-no-clear">';
        $i = -1;
        foreach ($choices as $url => $label) {
            printf(
                '<li><label class="menu-item-title"><input type="checkbox" class="menu-item-checkbox" name="menu-item[%1$d][menu-item-object-id]" value="%1$d"> %2$s</label>'
                . '<input type="hidden" class="menu-item-type" name="menu-item[%1$d][menu-item-type]" value="custom">'
                . '<input type="hidden" class="menu-item-title" name="menu-item[%1$d][menu-item-title]" value="%3$s">'
                . '<input type="hidden" class="menu-item-url" name="menu-item[%1$d][menu-item-url]" value="%4$s"></li>',
                $i--, esc_html($label), esc_attr($label), esc_attr($url)
            );
        }
        echo '</ul></div><p class="button-controls"><span class="add-to-menu">';
        printf('<input type="submit" class="button submit-add-to-menu right" value="%s" name="add-werocket-login-item" id="submit-posttype-werocket-login">', esc_attr__('Ajouter au menu', 'werocket-tools'));
        echo '<span class="spinner"></span></span></p></div>';
    }

    /** @param object[] $items */
    public function resolve(array $items): array {
        $logged_in = is_user_logged_in();
        foreach ($items as $key => $item) {
            $url = (string) ($item->url ?? '');
            if (!in_array($url, [self::LOGIN, self::LOGOUT, self::BOTH], true)) {
                continue;
            }
            if (($url === self::LOGIN && $logged_in) || ($url === self::LOGOUT && !$logged_in)) {
                unset($items[$key]);
                continue;
            }
            $item->url = $logged_in ? wp_logout_url(home_url('/')) : wp_login_url();
            if ($url === self::BOTH) {
                $item->title = $logged_in ? __('Déconnexion', 'werocket-tools') : __('Connexion', 'werocket-tools');
            }
        }
        return $items;
    }
}
