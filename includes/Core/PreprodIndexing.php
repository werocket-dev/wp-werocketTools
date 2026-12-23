<?php
/**
 * Préprod de l'agence (*.werocket.ovh) : jamais indexée par les moteurs.
 *
 * Décidé à chaque requête d'après l'adresse demandée, sans rien enregistrer :
 * sur le domaine final, la règle ne s'applique plus, il n'y a donc aucune case
 * à décocher à la mise en ligne. Le mode maintenance de Breakdance ne suffit
 * pas : il répond 200 avec les balises « index » de la page demandée.
 */

namespace WeRocket\Tools\Core;

class PreprodIndexing {

    private const PREPROD_DOMAIN = 'werocket.ovh';

    public function init(): void {
        if (!self::is_preprod((string) ($_SERVER['HTTP_HOST'] ?? ''))) {
            return;
        }
        // L'en-tête vaut pour toute page, quel que soit le plugin SEO ou le thème.
        add_filter('wp_headers', [$this, 'header'], PHP_INT_MAX);
        // Balises alignées sur l'en-tête, pour ne pas afficher « index » dans le code source.
        add_filter('wp_robots', [$this, 'wp_robots'], PHP_INT_MAX);
        add_filter('rank_math/frontend/robots', [$this, 'rank_math_robots'], PHP_INT_MAX);
    }

    public static function is_preprod(string $host): bool {
        $host = rtrim((string) preg_replace('/:\d+$/', '', strtolower(trim($host))), '.');
        return $host === self::PREPROD_DOMAIN || str_ends_with($host, '.' . self::PREPROD_DOMAIN);
    }

    /** @param mixed $headers */
    public function header($headers): array {
        $headers = is_array($headers) ? $headers : [];
        $headers['X-Robots-Tag'] = 'noindex, nofollow';
        return $headers;
    }

    public function wp_robots(): array {
        return ['noindex' => true, 'nofollow' => true];
    }

    public function rank_math_robots(): array {
        return ['index' => 'noindex', 'follow' => 'nofollow'];
    }
}
