<?php
/**
 * Google Reviews Module
 */

namespace WeRocket\Tools\Modules\GoogleReviews;

use WeRocket\Tools\Admin\ViteAssets;
use WeRocket\Tools\Modules\AbstractModule;

class GoogleReviewsModule extends AbstractModule {

    public const CRON_HOOK = 'werocket_google_reviews_weekly_sync';
    public const LAST_SYNC_OPTION = 'werocket_google_reviews_last_sync';
    public const META_OPTION = 'werocket_google_reviews_meta';
    /** Catalogue d'avis accumulé au fil des synchronisations (cf. merge_into_store). */
    public const STORE_OPTION = 'werocket_google_reviews_store';
    private const STORE_MAX = 100;
    /** Borne haute du réglage « Nombre d'avis » (alignée sur l'UI admin). */
    public const MAX_REVIEWS_COUNT = 20;
    /** Délais proposés pour la mise à jour des avis (secondes) : 1 h, 6 h, 24 h. */
    private const REFRESH_INTERVALS = [HOUR_IN_SECONDS, 6 * HOUR_IN_SECONDS, DAY_IN_SECONDS];

    protected string $id = 'google_reviews';
    protected string $name = 'Avis Google';
    protected string $description = 'Affiche et gère les avis de votre fiche Google Business Profile.';
    protected string $icon = '<svg class="w-6 h-6 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>';
    protected string $option_key = 'werocket_google_reviews_settings';

    private bool $assets_enqueued = false;

    public function init(): void {
        add_shortcode('werocket_reviews', [$this, 'render_shortcode']);
        add_shortcode('werocket_reviews_badge', [$this, 'render_badge_shortcode']);

        // Cron hook callback (toujours enregistré pour que WP-Cron puisse l'appeler)
        add_action(self::CRON_HOOK, [$this, 'force_refresh']);

        // Planifier le cron si pas encore programmé
        if (!wp_next_scheduled(self::CRON_HOOK)) {
            wp_schedule_event(time() + HOUR_IN_SECONDS, 'weekly', self::CRON_HOOK);
        }

        // Sur le site, les scripts ne partent que si un shortcode est rendu. Dans un
        // éditeur visuel, les shortcodes arrivent après coup, en AJAX : toujours chargés.
        if (!is_admin() && ViteAssets::is_visual_builder()) {
            add_action('wp_enqueue_scripts', [$this, 'enqueue_frontend_assets']);
        }

        add_action('update_option_' . $this->option_key, [$this, 'purge_on_place_change'], 10, 2);
    }

    /**
     * Fiche Google changée ou vidée : on efface avis, note, état de synchro et
     * cache de l'ancienne fiche. Vider l'identifiant ramène le module à zéro
     * (utile sur le site modèle, que l'on clone pour chaque client).
     */
    public function purge_on_place_change($old, $new): void {
        $old_place = is_array($old) ? (string) ($old['google_place_id'] ?? '') : '';
        $new_place = is_array($new) ? (string) ($new['google_place_id'] ?? '') : '';
        if ($old_place === $new_place) {
            return;
        }
        delete_option(self::STORE_OPTION);
        delete_option(self::META_OPTION);
        delete_option(self::LAST_SYNC_OPTION);
        delete_transient('werocket_google_reviews_' . md5($old_place));
    }

    public static function unschedule_cron(): void {
        $timestamp = wp_next_scheduled(self::CRON_HOOK);
        if ($timestamp !== false) {
            wp_unschedule_event($timestamp, self::CRON_HOOK);
        }
        wp_clear_scheduled_hook(self::CRON_HOOK);
    }

    public function render_settings(): void {}

    private const TEMPLATES = ['minimal', 'classic', 'card', 'quote', 'google'];
    private const SHADOWS = ['none', 'subtle', 'medium', 'strong'];

    /** Clé API Google Places de l'agence, fournie par défaut sur chaque site. */
    private const DEFAULT_GOOGLE_API_KEY = 'AIzaSyAdbeN4FGLGh4DsP63i5DYyQCsSVQ8Zjsw';

    /**
     * Réglages pour l'écran d'admin : la clé de l'agence n'y est jamais renvoyée
     * (champ vide = clé de l'agence). Sinon tout administrateur du site, client
     * compris, pouvait l'afficher. Un champ vide renvoyé à l'enregistrement
     * redevient la clé de l'agence (sanitize_settings).
     */
    public function get_admin_settings(): array {
        $settings = $this->get_settings();
        if (($settings['google_api_key'] ?? '') === self::DEFAULT_GOOGLE_API_KEY) {
            $settings['google_api_key'] = '';
        }
        return $settings;
    }

    protected function get_default_settings(): array {
        return [
            'google_place_id' => '',
            'google_api_key' => self::DEFAULT_GOOGLE_API_KEY,
            'template' => 'classic',
            'display_style' => 'grid',
            'reviews_count' => 5,
            'min_rating' => 4,
            'show_rating' => true,
            'show_date' => true,
            'show_avatar' => true,
            'cache_duration' => 3600,
            'custom_css' => '',

            'grid_columns'    => ['desktop' => 3,  'tablet' => 2,  'mobile' => 1],
            'grid_gap'        => ['desktop' => 16, 'tablet' => 12, 'mobile' => 8],
            'card_padding'    => ['desktop' => 24, 'tablet' => 20, 'mobile' => 16],
            'carousel_slides' => ['desktop' => 3,  'tablet' => 2,  'mobile' => 1],

            'card_radius' => 12,
            'card_shadow' => 'subtle',

            // Personnalisation ('' = couleur par défaut du template)
            'card_bg_color' => '',
            'text_color' => '',
            'star_color' => '',
            'avatar_size' => 40,
            'show_google_badge' => true,

            // Badge note Google ([werocket_reviews_badge])
            'badge_show_logo' => true,
            'badge_show_rating' => true,
            'badge_show_stars' => true,
            'badge_show_count' => true,
            'badge_card' => true,  // false = transparent : sans fond, bordure ni padding
            'badge_rating_color' => '',
            'badge_star_color' => '',
            'badge_count_color' => '',

            'carousel_autoplay' => false,
            'carousel_autoplay_speed' => 5,
            'carousel_loop' => true,
            'carousel_show_arrows' => true,
            'carousel_show_dots' => true,
        ];
    }

    /**
     * Délai de mise à jour des avis : une des valeurs proposées par l'écran
     * (1 h, 6 h, 24 h). 0 ou une valeur libre d'avant est ramenée à la plus proche
     * au-dessus (0 voulait dire « jamais » : la page ne se rafraîchissait plus).
     */
    private static function snap_refresh_interval(int $seconds): int {
        foreach (self::REFRESH_INTERVALS as $allowed) {
            if ($seconds <= $allowed) {
                return $seconds <= 0 ? self::REFRESH_INTERVALS[0] : $allowed;
            }
        }
        return self::REFRESH_INTERVALS[count(self::REFRESH_INTERVALS) - 1];
    }

    private function sanitize_responsive($data, int $min, int $max, array $defaults): array {
        if (!is_array($data)) {
            // Migration de l'ancien format plat (number ou string)
            if (is_numeric($data)) {
                $val = max($min, min($max, (int) $data));
                return ['desktop' => $val, 'tablet' => $val, 'mobile' => $val];
            }
            return $defaults;
        }
        return [
            'desktop' => max($min, min($max, (int) ($data['desktop'] ?? $defaults['desktop']))),
            'tablet'  => max($min, min($max, (int) ($data['tablet']  ?? $defaults['tablet']))),
            'mobile'  => max($min, min($max, (int) ($data['mobile']  ?? $defaults['mobile']))),
        ];
    }

    protected function sanitize_settings(array $data): array {
        $template = $data['template'] ?? 'classic';
        if (!in_array($template, self::TEMPLATES, true)) {
            $template = 'classic';
        }

        $shadow = $data['card_shadow'] ?? 'subtle';
        if (!in_array($shadow, self::SHADOWS, true)) {
            $shadow = 'subtle';
        }

        // Migration "old" grid_gap (sm/md/lg) → numérique
        $old_gap_map = ['sm' => 8, 'md' => 16, 'lg' => 24];
        if (isset($data['grid_gap']) && is_string($data['grid_gap']) && isset($old_gap_map[$data['grid_gap']])) {
            $v = $old_gap_map[$data['grid_gap']];
            $data['grid_gap'] = ['desktop' => $v, 'tablet' => $v, 'mobile' => max(8, $v - 4)];
        }

        $autoplay_speed = (int) ($data['carousel_autoplay_speed'] ?? 5);
        $autoplay_speed = max(2, min(30, $autoplay_speed));

        $card_radius = (int) ($data['card_radius'] ?? 12);
        $card_radius = max(0, min(32, $card_radius));

        $avatar_size = (int) ($data['avatar_size'] ?? 40);
        $avatar_size = max(24, min(72, $avatar_size));

        // Champ vidé = retour à la clé agence par défaut (jamais de clé vide)
        $api_key = sanitize_text_field($data['google_api_key'] ?? '');
        if ($api_key === '') {
            $api_key = self::DEFAULT_GOOGLE_API_KEY;
        }

        return [
            'google_place_id' => sanitize_text_field($data['google_place_id'] ?? ''),
            'google_api_key' => $api_key,
            'template' => $template,
            'display_style' => sanitize_key($data['display_style'] ?? 'grid'),
            'reviews_count' => max(1, min(self::MAX_REVIEWS_COUNT, absint($data['reviews_count'] ?? 5))),
            'min_rating' => max(1, min(5, absint($data['min_rating'] ?? 4))),
            'show_rating' => !empty($data['show_rating']),
            'show_date' => !empty($data['show_date']),
            'show_avatar' => !empty($data['show_avatar']),
            'cache_duration' => self::snap_refresh_interval(absint($data['cache_duration'] ?? 3600)),
            // Plus d'UI pour custom_css : on préserve l'existant si absent du payload
            'custom_css' => sanitize_textarea_field($data['custom_css'] ?? ($this->get_settings()['custom_css'] ?? '')),

            'grid_columns'    => $this->sanitize_responsive($data['grid_columns']    ?? null, 1, 4,  ['desktop' => 3,  'tablet' => 2,  'mobile' => 1]),
            'grid_gap'        => $this->sanitize_responsive($data['grid_gap']        ?? null, 0, 48, ['desktop' => 16, 'tablet' => 12, 'mobile' => 8]),
            'card_padding'    => $this->sanitize_responsive($data['card_padding']    ?? null, 8, 40, ['desktop' => 24, 'tablet' => 20, 'mobile' => 16]),
            'carousel_slides' => $this->sanitize_responsive($data['carousel_slides'] ?? null, 1, 4,  ['desktop' => 3,  'tablet' => 2,  'mobile' => 1]),

            'card_radius' => $card_radius,
            'card_shadow' => $shadow,

            'card_bg_color' => self::sanitize_hex_color($data['card_bg_color'] ?? ''),
            'text_color' => self::sanitize_hex_color($data['text_color'] ?? ''),
            'star_color' => self::sanitize_hex_color($data['star_color'] ?? ''),
            'avatar_size' => $avatar_size,
            'show_google_badge' => !empty($data['show_google_badge']),

            'badge_show_logo' => !empty($data['badge_show_logo']),
            'badge_show_rating' => !empty($data['badge_show_rating']),
            'badge_show_stars' => !empty($data['badge_show_stars']),
            'badge_show_count' => !empty($data['badge_show_count']),
            'badge_card' => !empty($data['badge_card']),
            'badge_rating_color' => self::sanitize_hex_color($data['badge_rating_color'] ?? ''),
            'badge_star_color' => self::sanitize_hex_color($data['badge_star_color'] ?? ''),
            'badge_count_color' => self::sanitize_hex_color($data['badge_count_color'] ?? ''),

            'carousel_autoplay' => !empty($data['carousel_autoplay']),
            'carousel_autoplay_speed' => $autoplay_speed,
            'carousel_loop' => !empty($data['carousel_loop']),
            'carousel_show_arrows' => !empty($data['carousel_show_arrows']),
            'carousel_show_dots' => !empty($data['carousel_show_dots']),
        ];
    }

    public function enqueue_frontend_assets(): void {
        if ($this->assets_enqueued) {
            return;
        }
        $this->assets_enqueued = true;
        ViteAssets::enqueue_entry('frontend/reviews/main.tsx', 'werocket-reviews', [], true);

        // REST URL pour le widget
        wp_add_inline_script(
            'werocket-reviews',
            'window.werocketFrontend = window.werocketFrontend || {}; window.werocketFrontend.restUrl = ' . wp_json_encode(rest_url('werocket/v1/')) . ';',
            'before'
        );
    }

    public function render_shortcode(array $atts = []): string {
        $this->enqueue_frontend_assets();
        $settings = $this->get_settings();
        $atts = shortcode_atts([
            'count' => $settings['reviews_count'] ?? 5,
            'style' => $settings['display_style'] ?? 'grid',
            'template' => $settings['template'] ?? 'classic',
        ], $atts);

        $template = in_array($atts['template'], self::TEMPLATES, true) ? $atts['template'] : 'classic';

        return sprintf(
            '<div class="werocket-reviews-mount" data-count="%d" data-style="%s" data-template="%s">%s</div>',
            absint($atts['count']),
            esc_attr($atts['style']),
            esc_attr($template),
            $this->mount_placeholder(__('Avis Google', 'werocket-tools'))
        );
    }

    /**
     * Contenu de secours affiché dans la div de montage tant que le widget
     * React n'a pas pris la main (builder sans nos scripts, JS bloqué…).
     * React remplace ce contenu au mount — invisible en usage normal.
     */
    private function mount_placeholder(string $label): string {
        return sprintf(
            '<div style="padding:20px;border:1px dashed #D0D5DD;border-radius:12px;color:#98A2B3;font:500 13px/1.4 system-ui,-apple-system,sans-serif;text-align:center;">%s</div>',
            esc_html($label)
        );
    }

    /**
     * [werocket_reviews_badge] — logo Google + note + étoiles + nombre d'avis.
     * Chaque élément est désactivable par attribut : logo, note, etoiles, avis
     * (valeurs "true"/"false"). Sans attribut, le réglage admin s'applique.
     * Ex : [werocket_reviews_badge logo="false" avis="false"]
     */
    public function render_badge_shortcode(array $atts = []): string {
        $this->enqueue_frontend_assets();
        $atts = shortcode_atts([
            'logo'    => '',
            'note'    => '',
            'etoiles' => '',
            'avis'    => '',
            'carte'   => '',
        ], $atts);

        // '' = défaut réglages, sinon "1"/"0" tranché côté widget React
        $tri = static function (string $value): string {
            if ($value === '') {
                return '';
            }
            return in_array(strtolower($value), ['false', '0', 'no', 'non', 'off'], true) ? '0' : '1';
        };

        return sprintf(
            '<div class="werocket-badge-mount" data-logo="%s" data-note="%s" data-etoiles="%s" data-avis="%s" data-carte="%s">%s</div>',
            esc_attr($tri($atts['logo'])),
            esc_attr($tri($atts['note'])),
            esc_attr($tri($atts['etoiles'])),
            esc_attr($tri($atts['avis'])),
            esc_attr($tri($atts['carte'])),
            $this->mount_placeholder(__('Badge note Google', 'werocket-tools'))
        );
    }

    /** Note globale + nombre total d'avis (mis à jour à chaque appel API réussi). */
    public function get_meta(): ?array {
        $meta = get_option(self::META_OPTION, null);
        if (!is_array($meta) || !isset($meta['rating'])) {
            return null;
        }
        $place = (string) ($this->get_settings()['google_place_id'] ?? '');
        if ($place === '') {
            return null;
        }
        // Note enregistrée avant qu'on y note la fiche : on se fie au catalogue,
        // qui, lui, connaît sa fiche. Sinon un clone afficherait la note d'un autre lieu.
        $meta_place = $meta['place_id'] ?? null;
        if ($meta_place === null) {
            $store = get_option(self::STORE_OPTION, null);
            $meta_place = is_array($store) ? ($store['place_id'] ?? '') : '';
        }
        return $meta_place === $place ? $meta : null;
    }

    public function fetch_reviews(): array {
        $settings = $this->get_settings();
        $cache_key = $this->get_cache_key($settings);

        $cached = get_transient($cache_key);
        if ($cached !== false) {
            return $cached;
        }

        $reviews = [];

        if (!empty($settings['google_place_id']) && !empty($settings['google_api_key'])) {
            $result = $this->call_google_api($settings);
            // Échec API : on sert le catalogue accumulé plutôt qu'une page vide
            $reviews = is_wp_error($result) ? $this->get_store_reviews($settings['google_place_id']) : $result;
        }

        if (!empty($reviews)) {
            set_transient($cache_key, $reviews, (int) ($settings['cache_duration'] ?? 3600));
        }

        return $reviews;
    }

    /**
     * Force refresh: clear cache + re-fetch from Google API. Returns array with
     * 'success', 'count', 'timestamp', 'error' (if any).
     */
    public function force_refresh(): array {
        $settings = $this->get_settings();

        if (empty($settings['google_place_id']) || empty($settings['google_api_key'])) {
            // Module volontairement vide (ex. site modèle) : pas un échec à afficher
            // ni à transmettre aux clones. L'erreur est seulement renvoyée à l'appelant.
            delete_option(self::LAST_SYNC_OPTION);
            return [
                'success'   => false,
                'count'     => 0,
                'timestamp' => time(),
                'error'     => __('Identifiant de la fiche Google ou clé Google manquant.', 'werocket-tools'),
            ];
        }

        $cache_key = $this->get_cache_key($settings);
        delete_transient($cache_key);

        $reviews = $this->call_google_api($settings);

        $result = [
            'success'   => !is_wp_error($reviews),
            'count'     => is_wp_error($reviews) ? 0 : count($reviews),
            'timestamp' => time(),
            'error'     => is_wp_error($reviews) ? $reviews->get_error_message() : null,
        ];

        if (!is_wp_error($reviews) && !empty($reviews)) {
            set_transient($cache_key, $reviews, (int) ($settings['cache_duration'] ?? 3600));
        }

        update_option(self::LAST_SYNC_OPTION, $result);

        return $result;
    }

    public function get_last_sync(): ?array {
        $stored = get_option(self::LAST_SYNC_OPTION, null);
        return is_array($stored) ? $stored : null;
    }

    private function get_cache_key(array $settings): string {
        return 'werocket_google_reviews_' . md5($settings['google_place_id'] ?? '');
    }

    /**
     * Récupère les avis Google et les fusionne dans le catalogue persistant.
     *
     * L'API Place Details ne renvoie jamais plus de 5 avis par appel. Pour
     * dépasser cette limite, on interroge les deux tris disponibles
     * (« most_relevant » puis « newest », jusqu'à 10 avis distincts) et on
     * accumule le résultat dans STORE_OPTION d'une synchronisation à l'autre :
     * le catalogue s'enrichit au fil des semaines et le réglage « Nombre
     * d'avis » peut ainsi réellement dépasser 5.
     *
     * @return array|\WP_Error Catalogue complet (trié du plus récent au plus
     *                         ancien), ou WP_Error détaillant l'échec du
     *                         premier appel (réseau, HTTP, status Google ≠ OK).
     */
    private function call_google_api(array $settings) {
        $primary = $this->request_place_details($settings, 'most_relevant');

        if (is_wp_error($primary)) {
            return $primary;
        }

        // Note globale + total d'avis pour le badge [werocket_reviews_badge]
        if (isset($primary['rating'])) {
            update_option(self::META_OPTION, [
                'place_id' => (string) $settings['google_place_id'],
                'rating'  => round((float) $primary['rating'], 1),
                'total'   => (int) ($primary['user_ratings_total'] ?? 0),
                'updated' => time(),
            ]);
        }

        $fetched = $primary['reviews'] ?? [];

        // Second tri : optionnel, un échec ici ne doit pas faire perdre les 5 premiers
        $newest = $this->request_place_details($settings, 'newest');
        if (!is_wp_error($newest) && !empty($newest['reviews'])) {
            $fetched = array_merge($fetched, $newest['reviews']);
        }

        return $this->merge_into_store((string) $settings['google_place_id'], $fetched);
    }

    /**
     * Un appel Place Details pour un tri donné.
     *
     * @return array|\WP_Error Le nœud `result` de la réponse Google.
     */
    private function request_place_details(array $settings, string $sort) {
        $url = add_query_arg([
            'place_id' => $settings['google_place_id'],
            'fields' => 'reviews,rating,user_ratings_total',
            'reviews_sort' => $sort,
            'language' => substr(get_locale(), 0, 2) ?: 'fr',
            'key' => $settings['google_api_key'],
        ], 'https://maps.googleapis.com/maps/api/place/details/json');

        $response = wp_remote_get($url, ['timeout' => 15]);

        if (is_wp_error($response)) {
            return new \WP_Error('http_error', sprintf(
                /* translators: %s: error message */
                __('Impossible de contacter l\'API Google : %s', 'werocket-tools'),
                $response->get_error_message()
            ));
        }

        $code = wp_remote_retrieve_response_code($response);
        $body = json_decode(wp_remote_retrieve_body($response), true);

        if ($code !== 200 || !is_array($body)) {
            return new \WP_Error('http_error', sprintf(
                /* translators: %d: HTTP status code */
                __('Réponse inattendue de l\'API Google (HTTP %d).', 'werocket-tools'),
                (int) $code
            ));
        }

        $status = $body['status'] ?? 'UNKNOWN';

        if ($status !== 'OK') {
            $hints = [
                'REQUEST_DENIED'   => __('Requête refusée : vérifiez que l\'API « Places API » est activée sur votre projet Google Cloud et que la clé n\'est pas restreinte par référent HTTP (les restrictions par site web bloquent les appels serveur — utilisez une restriction par adresse IP ou par API).', 'werocket-tools'),
                'INVALID_REQUEST'  => __('L\'identifiant de la fiche Google semble mal formé.', 'werocket-tools'),
                'NOT_FOUND'        => __('Fiche Google introuvable : vérifiez l\'identifiant de la fiche.', 'werocket-tools'),
                'OVER_QUERY_LIMIT' => __('Quota Google dépassé : vérifiez la facturation de votre projet Google Cloud.', 'werocket-tools'),
                'ZERO_RESULTS'     => __('Aucun résultat pour cet identifiant de fiche.', 'werocket-tools'),
            ];

            $message = $hints[$status] ?? sprintf(
                /* translators: %s: Google API status */
                __('Erreur Google API : %s', 'werocket-tools'),
                $status
            );

            if (!empty($body['error_message'])) {
                $message .= ' — ' . sanitize_text_field($body['error_message']);
            }

            return new \WP_Error('google_api_' . strtolower($status), $message);
        }

        return is_array($body['result'] ?? null) ? $body['result'] : [];
    }

    /**
     * Fusionne des avis fraîchement récupérés dans le catalogue persistant.
     *
     * Google n'autorise qu'un avis par utilisateur et par lieu : la clé de
     * dédoublonnage est donc l'auteur (author_url, sinon author_name). Un avis
     * réédité remplace l'ancien. Le catalogue est trié du plus récent au plus
     * ancien et borné à STORE_MAX. Un changement de Place ID le réinitialise.
     *
     * @return array Catalogue fusionné.
     */
    private function merge_into_store(string $place_id, array $fetched): array {
        $indexed = [];

        foreach ($this->get_store_reviews($place_id) as $review) {
            $indexed[$this->review_key($review)] = $review;
        }

        foreach ($fetched as $review) {
            if (!is_array($review) || !isset($review['rating'])) {
                continue;
            }
            $key = $this->review_key($review);
            $existing = $indexed[$key] ?? null;
            if ($existing === null || (int) ($review['time'] ?? 0) >= (int) ($existing['time'] ?? 0)) {
                $indexed[$key] = $review;
            }
        }

        $merged = array_values($indexed);
        usort($merged, static fn(array $a, array $b): int => (int) ($b['time'] ?? 0) <=> (int) ($a['time'] ?? 0));
        $merged = array_slice($merged, 0, self::STORE_MAX);

        update_option(self::STORE_OPTION, [
            'place_id' => $place_id,
            'reviews'  => $merged,
            'updated'  => time(),
        ], false);

        return $merged;
    }

    /** Avis du catalogue persistant pour ce Place ID (vide si autre lieu ou jamais synchronisé). */
    private function get_store_reviews(string $place_id): array {
        $store = get_option(self::STORE_OPTION, null);

        if (!is_array($store) || ($store['place_id'] ?? null) !== $place_id || !is_array($store['reviews'] ?? null)) {
            return [];
        }

        return $store['reviews'];
    }

    private function review_key(array $review): string {
        $author = !empty($review['author_url']) ? (string) $review['author_url'] : (string) ($review['author_name'] ?? '');
        return md5($author !== '' ? $author : wp_json_encode($review));
    }
}
