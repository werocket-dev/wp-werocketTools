<?php
/**
 * Adresse de connexion personnalisée : la page de connexion WordPress est servie
 * sur https://site/<adresse>/ ; wp-login.php, /login, /admin et /wp-admin/ pour
 * un visiteur non connecté renvoient vers une page introuvable.
 *
 * Issue de secours : define('WEROCKET_DISABLE_LOGIN_URL', true) dans wp-config.php.
 */

namespace WeRocket\Tools\Modules\Security;

class LoginUrl {

    private string $slug;
    private string $redirect_slug;
    private bool $serve = false;
    private bool $block_login = false;

    public function __construct(string $slug, string $redirect_slug) {
        $this->slug = $slug;
        $this->redirect_slug = $redirect_slug !== '' ? $redirect_slug : 'not_found';
    }

    public function register(): void {
        $this->parse_request();

        add_action('wp_loaded', [$this, 'route'], 1);
        add_filter('site_url', [$this, 'filter_url'], 10, 1);
        add_filter('network_site_url', [$this, 'filter_url'], 10, 1);
        add_filter('wp_redirect', [$this, 'filter_url'], 10, 1);
        // /login, /admin et /dashboard ne doivent plus mener à la page de connexion.
        remove_action('template_redirect', 'wp_redirect_admin_locations', 1000);
    }

    public function login_url(): string {
        return home_url('/' . $this->slug . '/');
    }

    /** Chemin demandé, relatif à l'adresse du site, sans barres aux extrémités. */
    private static function relative_path(): string {
        $path = rawurldecode((string) wp_parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH));
        $home = (string) wp_parse_url(home_url('/'), PHP_URL_PATH);
        $home = $home === '' ? '/' : $home;
        if (str_starts_with($path, $home)) {
            $path = substr($path, strlen($home));
        }
        return strtolower(trim($path, '/'));
    }

    private function parse_request(): void {
        if (defined('WP_CLI') || wp_doing_cron()) {
            return;
        }
        $relative = self::relative_path();
        if ($relative === $this->slug) {
            $this->serve = true;
            $GLOBALS['pagenow'] = 'wp-login.php';
            return;
        }
        $script = basename((string) wp_parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH));
        $action = isset($_GET['action']) ? sanitize_key((string) $_GET['action']) : '';
        if (($script === 'wp-login.php' || in_array($relative, ['wp-login', 'login', 'admin', 'dashboard'], true))
            && $action !== 'postpass') { // formulaire des pages protégées par mot de passe
            $this->block_login = true;
            $GLOBALS['pagenow'] = 'index.php';
        }
    }

    public function route(): void {
        if ($this->serve) {
            $this->serve_login();
        }
        if ($this->block_login || $this->is_logged_out_admin()) {
            $this->not_found();
        }
    }

    private function is_logged_out_admin(): bool {
        if (!is_admin() || is_user_logged_in() || wp_doing_ajax() || wp_doing_cron()) {
            return false;
        }
        return !in_array($GLOBALS['pagenow'] ?? '', ['admin-post.php', 'admin-ajax.php'], true);
    }

    private function serve_login(): void {
        global $error, $interim_login, $action, $user_login;
        if (is_user_logged_in() && !isset($_REQUEST['action'])) {
            wp_safe_redirect(admin_url());
            exit;
        }
        $user_login = '';
        @require_once ABSPATH . 'wp-login.php';
        exit;
    }

    private function not_found(): void {
        nocache_headers();
        wp_safe_redirect(home_url('/' . $this->redirect_slug . '/'), 302);
        exit;
    }

    /** Remplace wp-login.php par la nouvelle adresse dans les liens générés par WordPress. */
    public function filter_url($url) {
        if (!is_string($url) || !str_contains($url, 'wp-login.php') || str_contains($url, 'action=postpass')) {
            return $url;
        }
        $query = (string) wp_parse_url($url, PHP_URL_QUERY);
        return $this->login_url() . ($query !== '' ? '?' . $query : '');
    }
}
