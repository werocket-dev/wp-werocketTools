<?php
/**
 * Masque l'identifiant de connexion des auteurs dans les adresses publiques.
 *
 * WordPress affiche /author/<identifiant>/ : la moitié du couple identifiant +
 * mot de passe est donc publique. On remplace l'identifiant par une chaîne
 * chiffrée à partir du numéro de l'utilisateur, partout où il s'affiche
 * (liens d'auteur, classes CSS de la page, API REST /wp/v2/users), et l'ancien
 * /author/<identifiant>/ répond « introuvable ».
 *
 * Même chiffrement qu'Admin and Site Enhancements (AES-256, clé tirée du sel
 * « auth » du site) : les adresses d'auteurs déjà publiées par ASE restent
 * valables quand ce module prend le relais.
 */

namespace WeRocket\Tools\Modules\Security;

class AuthorSlugs {

    public function register(): void {
        add_action('pre_get_posts', [$this, 'resolve_author_query']);
        add_filter('author_link', [$this, 'author_link'], 10, 3);
        add_filter('body_class', [$this, 'body_class'], 20);
        add_filter('rest_prepare_user', [$this, 'rest_user'], 10, 2);
        add_filter('rest_user_query', [$this, 'rest_user_query'], 10, 1);
    }

    public static function encrypt(int $user_id): string {
        $raw = openssl_encrypt(base_convert((string) $user_id, 10, 36), 'aes-256-ecb', self::key(), OPENSSL_RAW_DATA);
        return is_string($raw) ? bin2hex($raw) : (string) $user_id;
    }

    /** @return int Numéro de l'utilisateur, 0 si la chaîne n'en est pas un chiffrement valide. */
    public static function decrypt(string $slug): int {
        if ($slug === '' || !ctype_xdigit($slug) || strlen($slug) % 32 !== 0) {
            return 0;
        }
        $plain = openssl_decrypt((string) pack('H*', $slug), 'aes-256-ecb', self::key(), OPENSSL_RAW_DATA);
        if (!is_string($plain) || $plain === '') {
            return 0;
        }
        $id = base_convert($plain, 36, 10);
        return ctype_digit($id) ? (int) $id : 0;
    }

    /** Clé identique à celle d'ASE (voir l'en-tête du fichier). */
    private static function key(): string {
        return hash('sha256', 'asenha_author_slug|' . wp_salt('auth'), true);
    }

    public function resolve_author_query($query): void {
        if (!$query instanceof \WP_Query || !$query->is_main_query() || !$query->is_author()) {
            return;
        }
        $name = $query->get('author_name');
        if (!is_string($name) || $name === '') {
            return;
        }
        $user = get_user_by('id', self::decrypt($name));
        if ($user instanceof \WP_User) {
            $query->set('author_name', $user->user_nicename);
            return;
        }
        // Identifiant en clair ou chaîne inconnue : page introuvable. WordPress
        // n'envoie le code 404 que pour les 404 qu'il décide lui-même.
        $query->set_404();
        $query->is_author = false;
        $query->is_archive = false;
        status_header(404);
        nocache_headers();
    }

    public function author_link($link, $user_id, $nicename) {
        if (!is_string($link) || !is_string($nicename) || $nicename === '') {
            return $link;
        }
        return str_replace('/' . $nicename, '/' . self::encrypt((int) $user_id), $link);
    }

    /** WordPress ajoute author-<identifiant> et author-<numéro> au <body> des pages d'auteur. */
    public function body_class($classes) {
        $author = is_author() ? get_queried_object() : null;
        if (!is_array($classes) || !$author instanceof \WP_User) {
            return $classes;
        }
        $leaks = ['author-' . sanitize_html_class($author->user_nicename, (string) $author->ID), 'author-' . (int) $author->ID];
        $out = array_values(array_diff($classes, $leaks));
        $out[] = 'author-' . self::encrypt((int) $author->ID);
        return $out;
    }

    public function rest_user($response, $user) {
        if ($response instanceof \WP_REST_Response && $user instanceof \WP_User) {
            $data = $response->get_data();
            if (is_array($data) && array_key_exists('slug', $data)) {
                $data['slug'] = self::encrypt((int) $user->ID);
                $response->set_data($data);
            }
        }
        return $response;
    }

    /**
     * Visiteurs de l'API /wp/v2/users : ?slug= n'accepte que la forme chiffrée,
     * ?search= ne fouille plus les identifiants, ?orderby=slug ne trahit plus leur ordre.
     */
    public function rest_user_query($args) {
        if (!is_array($args) || current_user_can('list_users')) {
            return $args;
        }
        if (!empty($args['nicename__in'])) {
            $names = [];
            foreach ((array) $args['nicename__in'] as $slug) {
                $user = is_string($slug) ? get_user_by('id', self::decrypt($slug)) : false;
                if ($user instanceof \WP_User) {
                    $names[] = $user->user_nicename;
                }
            }
            if ($names) {
                $args['nicename__in'] = array_values(array_unique($names));
            } else {
                unset($args['nicename__in']);
                $args['include'] = [0];
            }
        }
        if (!empty($args['search'])) {
            $columns = is_array($args['search_columns'] ?? null) ? $args['search_columns'] : ['ID', 'user_login', 'user_nicename', 'display_name'];
            $safe = array_values(array_diff($columns, ['user_login', 'user_nicename']));
            if ($safe) {
                $args['search_columns'] = $safe;
            } else {
                $args['include'] = [0];
                $args['search_columns'] = ['display_name'];
            }
        }
        if (($args['orderby'] ?? '') === 'user_nicename') {
            $args['orderby'] = 'display_name';
        }
        return $args;
    }
}
