<?php
/**
 * Module « Référencement » : relie le site à Google Search Console et à Bing
 * Webmaster Tools par le relais Werocket (remplace la connexion de Rank Math).
 *
 * Ce site ne garde qu'un jeton limité à ses propres données, chiffré, et les
 * deux balises de validation. Les accès Google et Bing restent sur le relais.
 */

namespace WeRocket\Tools\Modules\Seo;

use WeRocket\Tools\Modules\AbstractModule;
use WP_Error;
use WP_REST_Request;

class SeoModule extends AbstractModule {

    protected string $id = 'seo';
    protected string $name = 'Référencement';
    protected string $description = 'Relie le site à Google Search Console et à Bing Webmaster Tools, avec le compte Werocket.';
    protected string $icon = '';
    protected string $option_key = 'werocket_seo_settings';

    private const LINK_OPTION   = 'werocket_seo_link';
    private const STATE_PREFIX  = 'werocket_seo_state_';
    private const PENDING_CODE  = 'werocket_seo_pending_code';
    private const OVERVIEW      = 'werocket_seo_overview';
    private const OVERVIEW_TTL  = HOUR_IN_SECONDS;

    public function __construct() {
        // Les balises restent en place même module désactivé : Google et Bing
        // revérifient régulièrement, la propriété ne doit pas se perdre.
        add_action('wp_head', [$this, 'print_verification_tags'], 1);
    }

    public function init(): void {
        add_action('rest_api_init', [$this, 'register_routes']);
    }

    public function render_settings(): void {}

    protected function get_default_settings(): array {
        return ['sitemap' => ''];
    }

    protected function sanitize_settings(array $data): array {
        $path = ltrim(trim((string) ($data['sitemap'] ?? '')), '/');
        return ['sitemap' => preg_match('#^[A-Za-z0-9_./-]+\.xml$#', $path) && !str_contains($path, '..') ? $path : ''];
    }

    public function get_admin_settings(): array {
        return $this->get_settings() + ['sitemap_auto' => self::detect_sitemap()];
    }

    // ── Balises de validation ────────────────────────────────────────────

    public function print_verification_tags(): void {
        $link = get_option(self::LINK_OPTION);
        if (!is_array($link) || !self::same_site($link)) {
            return;
        }
        if (!empty($link['google_meta'])) {
            echo '<meta name="google-site-verification" content="' . esc_attr($link['google_meta']) . '" />' . "\n";
        }
        if (!empty($link['bing_meta'])) {
            echo '<meta name="msvalidate.01" content="' . esc_attr($link['bing_meta']) . '" />' . "\n";
        }
    }

    // ── Lien avec le relais ──────────────────────────────────────────────

    /** Adresse canonique du site : https://hote/chemin/ */
    public static function site_url(): string {
        $p = wp_parse_url(home_url('/'));
        return strtolower($p['scheme'] ?? 'https') . '://' . strtolower($p['host'] ?? '')
            . (isset($p['port']) ? ':' . (int) $p['port'] : '') . rtrim($p['path'] ?? '', '/') . '/';
    }

    private static function key(): string {
        return hash_hkdf('sha256', wp_salt('auth') . wp_salt('secure_auth'), SODIUM_CRYPTO_SECRETBOX_KEYBYTES, 'werocket-seo/token');
    }

    /** @return array<string, mixed>|null lien enregistré, jeton déchiffré */
    private static function link(): ?array {
        $link = get_option(self::LINK_OPTION);
        if (!is_array($link) || empty($link['token'])) {
            return null;
        }
        $raw = base64_decode((string) $link['token'], true);
        if ($raw === false || strlen($raw) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES) {
            return null;
        }
        $token = sodium_crypto_secretbox_open(substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), self::key());
        if ($token === false) {
            return null; // sels WordPress changés : il faut relier à nouveau
        }
        $link['token'] = $token;
        return $link;
    }

    private static function save_link(array $link): void {
        $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $link['token'] = base64_encode($nonce . sodium_crypto_secretbox((string) $link['token'], $nonce, self::key()));
        update_option(self::LINK_OPTION, $link, false);
    }

    private static function update_link(array $changes): void {
        $stored = get_option(self::LINK_OPTION);
        if (is_array($stored)) {
            update_option(self::LINK_OPTION, array_merge($stored, $changes), false);
        }
    }

    /** 'none' : pas relié · 'moved' : relié à une autre adresse · 'broken' : jeton illisible · 'ok'. */
    public static function link_state(): string {
        $stored = get_option(self::LINK_OPTION);
        if (!is_array($stored) || empty($stored['token'])) {
            return 'none';
        }
        if (!self::same_site($stored)) {
            return 'moved';
        }
        return self::link() ? 'ok' : 'broken';
    }

    /** Le site est-il toujours à l'adresse reliée (pas un clone, pas un changement de domaine) ? */
    private static function same_site(array $link): bool {
        return ($link['site_url'] ?? '') === self::site_url();
    }

    /** Chemin du sitemap : réglage, sinon celui de Rank Math / Yoast, sinon celui de WordPress. */
    public static function detect_sitemap(): string {
        if (defined('RANK_MATH_VERSION') || defined('WPSEO_VERSION')) {
            return 'sitemap_index.xml';
        }
        return 'wp-sitemap.xml';
    }

    private function sitemap(): string {
        return $this->get_settings()['sitemap'] ?: self::detect_sitemap();
    }

    // ── API REST ─────────────────────────────────────────────────────────

    public function register_routes(): void {
        $ns = 'werocket/v1';
        $admin = static fn (): bool|WP_Error => current_user_can('manage_options')
            ? true
            : new WP_Error('rest_forbidden', 'Permission refusée', ['status' => 403]);

        // Appelée par le relais pendant la liaison : preuve que ce site a reçu le code.
        register_rest_route($ns, '/seo/challenge', [
            'methods'             => 'GET',
            'callback'            => [$this, 'challenge'],
            'permission_callback' => '__return_true',
        ]);
        $routes = [
            ['/seo/status', 'GET', 'status'],
            ['/seo/connect', 'POST', 'connect'],
            ['/seo/callback', 'POST', 'callback'],
            ['/seo/verify', 'POST', 'verify'],
            ['/seo/sitemap', 'POST', 'submit_sitemap'],
            ['/seo/inspect', 'POST', 'inspect'],
            ['/seo/unlink', 'POST', 'unlink'],
        ];
        foreach ($routes as [$route, $method, $cb]) {
            register_rest_route($ns, $route, [
                'methods'             => $method,
                'callback'            => [$this, $cb],
                'permission_callback' => $admin,
            ]);
        }
    }

    private static function error(\RuntimeException $e): WP_Error {
        $status = $e->getCode() === 401 ? 409 : 502;
        $code = $e->getCode() === 401 ? 'werocket_seo_revoked' : 'werocket_seo_hub';
        $message = $e->getCode() === 401 ? 'Le relais ne reconnaît plus ce site : reliez-le à nouveau.' : $e->getMessage();
        return new WP_Error($code, $message, ['status' => $status]);
    }

    public function challenge(WP_REST_Request $request) {
        $code = get_transient(self::PENDING_CODE);
        $nonce = (string) $request->get_param('nonce');
        if (!is_string($code) || $code === '' || !preg_match('/^[a-f0-9]{32}$/', $nonce)) {
            return new WP_Error('werocket_seo_no_challenge', 'Aucune liaison en cours.', ['status' => 404]);
        }
        $response = rest_ensure_response(['proof' => hash_hmac('sha256', $nonce, $code)]);
        $response->header('Cache-Control', 'no-store');
        return $response;
    }

    public function connect() {
        $site = self::site_url();
        if (!str_starts_with($site, 'https://') && wp_get_environment_type() !== 'local') {
            return new WP_Error('werocket_seo_https', 'Le site doit être en https pour être relié.', ['status' => 400]);
        }
        $state = wp_generate_password(40, false, false);
        set_transient(self::STATE_PREFIX . get_current_user_id(), $state, 15 * MINUTE_IN_SECONDS);
        $return = admin_url('admin.php?page=werocket-tools&tab=seo');
        return rest_ensure_response(['url' => HubClient::connect_url($site, $state, $return)]);
    }

    /** Retour du relais : code à usage unique → jeton, puis balises, validation et sitemap. */
    public function callback(WP_REST_Request $request) {
        $code = (string) $request->get_param('code');
        $state = (string) $request->get_param('state');
        $key = self::STATE_PREFIX . get_current_user_id();
        $expected = get_transient($key);
        delete_transient($key);
        if (!is_string($expected) || !hash_equals($expected, $state) || !preg_match('/^[a-f0-9]{48}$/', $code)) {
            return new WP_Error('werocket_seo_state', 'Liaison expirée ou invalide : cliquez à nouveau sur « Relier le site ».', ['status' => 400]);
        }
        set_transient(self::PENDING_CODE, $code, 5 * MINUTE_IN_SECONDS);
        try {
            $res = HubClient::call('POST', '/exchange', ['code' => $code, 'site_url' => self::site_url()]);
        } catch (\RuntimeException $e) {
            return self::error($e);
        } finally {
            delete_transient(self::PENDING_CODE);
        }
        self::save_link([
            'token'           => (string) ($res['token'] ?? ''),
            'site_url'        => self::site_url(),
            'linked_at'       => gmdate('c'),
            'linked_by'       => get_current_user_id(),
            'google_meta'     => '',
            'bing_meta'       => '',
            'google_verified' => false,
            'bing_verified'   => false,
        ]);
        delete_transient(self::OVERVIEW);
        $link = self::link();
        $errors = [];
        try {
            $setup = HubClient::call('POST', '/setup', [], $link['token']);
            self::update_link(['google_meta' => (string) ($setup['google_meta'] ?? ''), 'bing_meta' => (string) ($setup['bing_meta'] ?? '')]);
            $errors = (array) ($setup['errors'] ?? []);
        } catch (\RuntimeException $e) {
            $errors[] = $e->getMessage();
        }
        // La validation lit la page d'accueil : les balises viennent d'être ajoutées.
        self::flush_page_cache();
        $verify = $this->do_verify();
        return rest_ensure_response(['linked' => true, 'errors' => array_values(array_merge($errors, $verify['errors'] ?? []))] + $this->state());
    }

    /** @return array<string, mixed> */
    private function do_verify(): array {
        $link = self::link();
        if (!$link) {
            return ['errors' => ['Site non relié.']];
        }
        try {
            $res = HubClient::call('POST', '/verify', ['sitemap' => $this->sitemap()], $link['token']);
        } catch (\RuntimeException $e) {
            return ['errors' => [$e->getMessage()]];
        }
        self::update_link(['google_verified' => !empty($res['google']), 'bing_verified' => !empty($res['bing'])]);
        delete_transient(self::OVERVIEW);
        return $res;
    }

    public function verify() {
        self::flush_page_cache();
        $res = $this->do_verify();
        return rest_ensure_response(['errors' => array_values((array) ($res['errors'] ?? []))] + $this->state());
    }

    public function submit_sitemap() {
        $link = self::link();
        if (!$link) {
            return new WP_Error('werocket_seo_not_linked', 'Site non relié.', ['status' => 400]);
        }
        try {
            $res = HubClient::call('POST', '/sitemap', ['sitemap' => $this->sitemap()], $link['token']);
        } catch (\RuntimeException $e) {
            return self::error($e);
        }
        delete_transient(self::OVERVIEW);
        return rest_ensure_response(['ok' => !empty($res['ok']), 'errors' => array_values((array) ($res['errors'] ?? []))]);
    }

    public function inspect(WP_REST_Request $request) {
        $link = self::link();
        $url = esc_url_raw((string) $request->get_param('url'));
        if (!$link || !str_starts_with($url, self::site_url())) {
            return new WP_Error('werocket_seo_bad_url', 'Page invalide.', ['status' => 400]);
        }
        try {
            $res = HubClient::call('POST', '/inspect', ['url' => $url], $link['token']);
        } catch (\RuntimeException $e) {
            return self::error($e);
        }
        delete_transient(self::OVERVIEW);
        return rest_ensure_response($res);
    }

    public function unlink() {
        $link = self::link();
        if ($link) {
            try {
                HubClient::call('POST', '/unlink', [], $link['token']);
            } catch (\RuntimeException $e) {
                // Lien déjà coupé côté relais : on nettoie quand même ici.
            }
        }
        delete_option(self::LINK_OPTION);
        delete_transient(self::OVERVIEW);
        return rest_ensure_response($this->state());
    }

    public function status(WP_REST_Request $request) {
        $state = $this->state();
        if (!$state['linked'] || $state['moved'] || $state['revoked']) {
            return rest_ensure_response($state + ['overview' => null, 'error' => null]);
        }
        $fresh = (bool) $request->get_param('fresh');
        $overview = $fresh ? false : get_transient(self::OVERVIEW);
        $error = null;
        if (!is_array($overview)) {
            try {
                $overview = HubClient::call('GET', '/overview', $fresh ? ['fresh' => 1] : [], self::link()['token']);
                set_transient(self::OVERVIEW, $overview, self::OVERVIEW_TTL);
                $g = (bool) ($overview['google']['verified'] ?? false);
                $b = (bool) ($overview['bing']['verified'] ?? false);
                self::update_link(['google_verified' => $g, 'bing_verified' => $b]);
                $state['google_verified'] = $g;
                $state['bing_verified'] = $b;
            } catch (\RuntimeException $e) {
                $overview = null;
                $error = self::error($e)->get_error_message();
                $state['revoked'] = $e->getCode() === 401;
            }
        }
        return rest_ensure_response($state + ['overview' => $overview, 'error' => $error]);
    }

    /** @return array<string, mixed> état local, sans le jeton */
    private function state(): array {
        $link = self::link();
        $stored = get_option(self::LINK_OPTION);
        $state = self::link_state();
        $link = $link ?: (is_array($stored) ? $stored : null);
        return [
            'linked'          => $state !== 'none',
            'moved'           => $state === 'moved',
            // Jeton illisible (sels WordPress changés) : comme un accès coupé, il faut relier à nouveau.
            'revoked'         => $state === 'broken',
            'site_url'        => self::site_url(),
            'linked_url'      => (string) ($link['site_url'] ?? ''),
            'linked_at'       => (string) ($link['linked_at'] ?? ''),
            'google_verified' => (bool) ($link['google_verified'] ?? false),
            'bing_verified'   => (bool) ($link['bing_verified'] ?? false),
            'sitemap'         => $this->sitemap(),
            'hub_url'         => HubClient::base(),
            'can_link'        => str_starts_with(self::site_url(), 'https://') || wp_get_environment_type() === 'local',
        ];
    }

    /** Vide le cache de page courant pour que la page d'accueil montre les balises. */
    private static function flush_page_cache(): void {
        if (function_exists('rocket_clean_home')) {
            rocket_clean_home();
        }
        do_action('litespeed_purge_all');
        do_action('werocket_seo_flush_page_cache');
    }
}
