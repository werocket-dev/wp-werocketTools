<?php
/**
 * Pages légales liées au bandeau cookies (politique de confidentialité,
 * mentions légales).
 *
 * Une page choisie est enregistrée par son identifiant : son lien suit
 * automatiquement le domaine du site (préprod puis production). Sans choix,
 * la page est trouvée automatiquement, dans cet ordre :
 *   1. la page publiée qui affiche le texte correspondant d'Infos société
 *      (shortcode [werocket_legal type="…"], contenu WordPress ou Breakdance) ;
 *   2. pour la confidentialité, la page déclarée dans Réglages → Confidentialité ;
 *   3. une page à l'adresse ou au titre attendus.
 * Les anciennes adresses saisies à la main restent utilisées tant qu'elles
 * pointent vers ce site ; une adresse d'un autre domaine (préprod restée dans
 * les réglages, site modèle…) est ignorée. Les deux liens ne pointent jamais
 * vers la même page.
 */

namespace WeRocket\Tools\Modules\Cookies;

class LegalPages {

    private const PRIVACY_SLUGS = [
        'politique-de-confidentialite', 'politique-confidentialite', 'confidentialite',
        // Ancienne adresse du site modèle, encore présente sur les sites créés avant sa correction.
        'politiques-de-confidentialites',
    ];
    private const IMPRINT_SLUGS = ['mentions-legales'];

    /** @var array<string, int>|null Pages trouvées par shortcode, le temps d'une requête. */
    private static ?array $by_shortcode = null;

    /**
     * @param array<string, mixed> $settings Réglages du module cookies.
     * @return array{privacy: array{id:int, url:string, title:string, auto:bool}, imprint: array{id:int, url:string, title:string, auto:bool}}
     */
    public static function resolve(array $settings): array {
        $texts     = (array) ($settings['texts'] ?? []);
        $shortcode = self::pages_by_shortcode();

        $imprint_found = $shortcode['mentions'] ?? self::find_page(self::IMPRINT_SLUGS, 'Mentions légales');
        $imprint = self::resolve_one(
            (int) ($settings['imprint_page_id'] ?? 0),
            (string) ($texts['imprint_url'] ?? ''),
            $imprint_found
        );

        $privacy_found = $shortcode['privacy'] ?? self::find_privacy_page($imprint['id']);
        $privacy = self::resolve_one(
            (int) ($settings['privacy_page_id'] ?? 0),
            (string) ($texts['privacy_policy_url'] ?? ''),
            $privacy_found !== $imprint['id'] ? $privacy_found : 0
        );

        // Garde-fou : une page trouvée automatiquement ne sert jamais aux deux liens.
        if ($privacy['auto'] && $privacy['id'] > 0 && $privacy['id'] === $imprint['id']) {
            $privacy = self::none();
        }

        return ['privacy' => $privacy, 'imprint' => $imprint];
    }

    /** @return array{id:int, url:string, title:string, auto:bool} */
    private static function resolve_one(int $chosen_id, string $legacy_url, int $found_id): array {
        if ($chosen_id > 0 && self::is_published_page($chosen_id)) {
            return self::page($chosen_id, false);
        }
        if ($legacy_url !== '' && self::is_on_this_site($legacy_url)) {
            $id = url_to_postid($legacy_url);
            return $id > 0 && self::is_published_page($id)
                ? self::page($id, false)
                : ['id' => 0, 'url' => $legacy_url, 'title' => '', 'auto' => false];
        }
        return $found_id > 0 ? self::page($found_id, true) : self::none();
    }

    /**
     * Pages publiées qui affichent un texte légal d'Infos société, par type.
     *
     * @return array<string, int> ['mentions' => id, 'privacy' => id, …]
     */
    private static function pages_by_shortcode(): array {
        if (self::$by_shortcode !== null) {
            return self::$by_shortcode;
        }
        global $wpdb;
        $like = '%' . $wpdb->esc_like('werocket_legal') . '%';
        // phpcs:ignore WordPress.DB.DirectDatabaseQuery
        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT p.ID, p.post_content, pm.meta_value
             FROM {$wpdb->posts} p
             LEFT JOIN {$wpdb->postmeta} pm ON pm.post_id = p.ID AND pm.meta_key = '_breakdance_data'
             WHERE p.post_type = 'page' AND p.post_status = 'publish'
               AND (p.post_content LIKE %s OR pm.meta_value LIKE %s)
             ORDER BY p.menu_order ASC, p.ID ASC
             LIMIT 20",
            $like,
            $like
        ));

        $found = [];
        foreach ((array) $rows as $row) {
            $text = (string) $row->post_content . ' ' . (string) $row->meta_value;
            // Le contenu Breakdance est du JSON : les guillemets y sont échappés (\" ou \\\").
            if (!preg_match_all('/werocket_legal([^\]]*)\]/', $text, $matches)) {
                continue;
            }
            foreach ($matches[1] as $attributes) {
                $type = preg_match('/type\s*=\s*[\\\\]*["\']?(mentions|privacy|cgv)/', $attributes, $m) ? $m[1] : 'mentions';
                $found[$type] ??= (int) $row->ID;
            }
        }
        return self::$by_shortcode = $found;
    }

    private static function find_privacy_page(int $imprint_id): int {
        $declared = (int) get_option('wp_page_for_privacy_policy');
        // Sur le site modèle, la page déclarée était un temps « Mentions légales » : on l'écarte.
        if ($declared > 0 && $declared !== $imprint_id && self::is_published_page($declared)) {
            return $declared;
        }
        $found = self::find_page(self::PRIVACY_SLUGS, 'Politique de confidentialité');
        return $found !== $imprint_id ? $found : 0;
    }

    /** @param string[] $slugs */
    private static function find_page(array $slugs, string $title): int {
        foreach ($slugs as $slug) {
            $page = get_page_by_path($slug, OBJECT, 'page');
            if ($page instanceof \WP_Post && $page->post_status === 'publish') {
                return (int) $page->ID;
            }
        }
        $query = new \WP_Query([
            'post_type'              => 'page',
            'post_status'            => 'publish',
            'title'                  => $title,
            'posts_per_page'         => 1,
            'fields'                 => 'ids',
            'no_found_rows'          => true,
            'update_post_meta_cache' => false,
            'update_post_term_cache' => false,
        ]);
        return (int) ($query->posts[0] ?? 0);
    }

    private static function is_published_page(int $id): bool {
        return get_post_type($id) === 'page' && get_post_status($id) === 'publish';
    }

    private static function is_on_this_site(string $url): bool {
        $host = wp_parse_url($url, PHP_URL_HOST);
        if ($host === null || $host === false) {
            return true; // adresse relative
        }
        $bare = static fn(string $h): string => preg_replace('/^www\./', '', strtolower($h)) ?? '';
        return $bare((string) $host) === $bare((string) wp_parse_url(home_url(), PHP_URL_HOST));
    }

    /** @return array{id:int, url:string, title:string, auto:bool} */
    private static function page(int $id, bool $auto): array {
        return [
            'id'    => $id,
            'url'   => (string) get_permalink($id),
            'title' => html_entity_decode(get_the_title($id), ENT_QUOTES, 'UTF-8'),
            'auto'  => $auto,
        ];
    }

    /** @return array{id:int, url:string, title:string, auto:bool} */
    private static function none(): array {
        return ['id' => 0, 'url' => '', 'title' => '', 'auto' => true];
    }
}
