<?php
/**
 * Client du relais Werocket SEO Hub (seo.werocket.fr).
 *
 * Le relais garde les accès Google et Bing de l'agence ; ce site ne détient
 * qu'un jeton qui ne donne accès qu'à ses propres données.
 */

namespace WeRocket\Tools\Modules\Seo;

class HubClient {

    public const DEFAULT_URL = 'https://seo.werocket.fr/';

    public static function base(): string {
        $url = defined('WEROCKET_SEO_HUB_URL') ? (string) WEROCKET_SEO_HUB_URL : self::DEFAULT_URL;
        return trailingslashit((string) apply_filters('werocket_seo_hub_url', $url));
    }

    /**
     * @return array<string, mixed>
     * @throws \RuntimeException message lisible en cas d'échec
     */
    public static function call(string $method, string $path, array $body = [], string $token = ''): array {
        $args = [
            'method'  => $method,
            'timeout' => 45,
            'headers' => ['Accept' => 'application/json'],
        ];
        if ($token !== '') {
            $args['headers']['Authorization'] = 'Bearer ' . $token;
        }
        $url = self::base() . 'wp-json/werocket-hub/v1' . $path;
        if ($method === 'GET') {
            $url = $body ? add_query_arg($body, $url) : $url;
        } else {
            $args['headers']['Content-Type'] = 'application/json';
            $args['body'] = wp_json_encode($body);
        }
        $res = wp_remote_request($url, $args);
        if (is_wp_error($res)) {
            throw new \RuntimeException('Relais Werocket injoignable : ' . $res->get_error_message());
        }
        $code = (int) wp_remote_retrieve_response_code($res);
        $data = json_decode((string) wp_remote_retrieve_body($res), true);
        if ($code < 200 || $code >= 300 || !is_array($data)) {
            $message = is_array($data) && !empty($data['message']) ? (string) $data['message'] : 'réponse inattendue (HTTP ' . $code . ')';
            throw new \RuntimeException($message, $code);
        }
        return $data;
    }

    /** Adresse de la page d'autorisation du relais pour ce site. */
    public static function connect_url(string $site, string $state, string $return): string {
        $r = rtrim(strtr(base64_encode((string) wp_json_encode(['site' => $site, 'state' => $state, 'return' => $return])), '+/', '-_'), '=');
        return self::base() . 'wp-admin/admin.php?page=wrhub-connect&r=' . $r;
    }
}
