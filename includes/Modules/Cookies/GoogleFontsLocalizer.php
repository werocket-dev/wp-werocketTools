<?php
/**
 * Hébergement local des Google Fonts.
 *
 * Une feuille fonts.googleapis.com appelée depuis la page transmet l'IP du
 * visiteur à Google avant tout consentement (cf. LG München, 20/01/2022).
 * Bloquer la feuille casserait la typographie du site : on la télécharge donc
 * une fois (CSS + fichiers woff2) dans uploads/werocket-fonts/<clé>/ et on
 * réécrit la page pour pointer vers cette copie.
 *
 * Couvre les <link> (thème, Breakdance, Blocksy, plugins…), les
 * `@import` vers fonts.googleapis.com dans les <style> de la page, et
 * retire les preconnect / dns-prefetch vers les domaines Google Fonts.
 */

namespace WeRocket\Tools\Modules\Cookies;

if (!defined('ABSPATH')) {
    exit;
}

final class GoogleFontsLocalizer {

    private const CSS_HOST  = 'fonts.googleapis.com';
    private const FONT_HOST = 'fonts.gstatic.com';
    private const DIR       = 'werocket-fonts';

    /** Incrémenter pour forcer un nouveau téléchargement de toutes les feuilles. */
    private const CACHE_VERSION = '1';

    /** UA d'un navigateur récent : Google ne sert du woff2 qu'aux navigateurs qu'il reconnaît. */
    private const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    private const TIMEOUT          = 8;
    private const MAX_CSS_BYTES    = 512 * 1024;
    private const MAX_FONT_BYTES   = 2 * 1024 * 1024;
    /** Breakdance demande 9 graisses × normal/italique pour une police statique, découpées par alphabet : ~100 fichiers par famille. */
    private const MAX_FONT_FILES   = 400;
    private const FONT_EXTENSIONS  = ['woff2', 'woff', 'ttf', 'otf', 'eot'];
    /** Fichiers de police téléchargés en parallèle. */
    private const PARALLEL         = 12;
    /** Temps maximal consacré aux téléchargements pendant une requête (première visite seulement). */
    private const TIME_BUDGET      = 20;
    /** Valeurs de rel qui ne sont que des indices réseau : supprimées, jamais localisées. */
    private const HINT_RELS        = ['preconnect', 'dns-prefetch', 'prefetch', 'prerender'];

    /** Après un échec, on n'essaie plus pendant ce délai (évite de ralentir chaque page). */
    private const RETRY_DELAY = HOUR_IN_SECONDS;

    /** Feuilles téléchargées au plus par requête, pour borner la latence de la première visite. */
    private int $downloads_left = 3;

    private ?float $deadline = null;

    /** @var array<string, string|null> URL Google → URL locale (null = indisponible), pour la requête en cours. */
    private array $resolved = [];

    /**
     * Réécrit le HTML : feuilles Google Fonts → copie locale, preconnect /
     * dns-prefetch Google Fonts supprimés. Si la copie locale ne peut pas être
     * produite, la feuille est retirée (le site retombe sur ses polices de
     * repli) plutôt que de laisser partir une requête vers Google.
     */
    public function rewrite_html(string $html): string {
        if (stripos($html, self::CSS_HOST) === false && stripos($html, self::FONT_HOST) === false) {
            return $html;
        }

        // Dans un <noscript> ou une chaîne de script, on ne change que l'adresse.
        $out = preg_replace_callback(
            '/<(noscript|script)\b.*?<\/\1\s*>|<link\b[^>]*>/is',
            fn (array $m): string => empty($m[1])
                ? $this->without_blocking($this->rewrite_link_tag($m[0]), $m[0])
                : (preg_replace_callback('/<link\b[^>]*>/i', fn (array $l): string => $this->rewrite_link_tag($l[0]), $m[0]) ?? $m[0]),
            $html
        );
        // Page trop lourde pour ce motif : la localisation (vie privée) passe avant la vitesse.
        $out ??= preg_replace_callback('/<link\b[^>]*>/i', fn (array $m): string => $this->rewrite_link_tag($m[0]), $html);
        if ($out === null) return $html;

        $out2 = preg_replace_callback(
            '/@import\s+(?:url\(\s*)?(["\']?)((?:https?:)?\/\/fonts\.googleapis\.com\/[^"\')\s;]+)\1\s*\)?([^;]*);/i',
            function (array $m): string {
                $local = $this->local_url($this->normalize_url($m[2]));
                if ($local === null) {
                    $this->mark_page_uncacheable();
                    return '';
                }
                return '@import url("' . esc_url_raw($local) . '")' . $m[3] . ';';
            },
            $out
        );

        return $out2 ?? $out;
    }

    /**
     * Feuille localisée → chargée sans retarder l'affichage : media="print" ne
     * bloque pas le rendu, onload la rend active. Le texte s'affiche d'abord dans
     * la police de repli. Pas de CSS recopié dans la page : Breakdance demande
     * toutes les graisses, soit jusqu'à 70 Ko par famille, à renvoyer à chaque page.
     */
    private function without_blocking(string $tag, string $original): string {
        if ($tag === '' || $tag === $original) return $tag;
        if (!preg_match('/\srel\s*=\s*(["\']?)stylesheet\1(?=[\s\/>])/i', $tag) || preg_match('/\s(onload|disabled)\b/i', $tag)) return $tag;

        $media = preg_match('/\smedia\s*=\s*(["\'])(.*?)\1/i', $tag, $m) ? trim($m[2]) : '';
        if ($media !== '' && strtolower($media) !== 'all') return $tag; // print, ou astuce équivalente déjà en place

        $async = preg_replace('/\smedia\s*=\s*(["\']).*?\1/i', '', $tag) ?? $tag;
        $async = preg_replace('/^<link\b/i', '<link media="print" onload="this.onload=null;this.media=\'all\'"', $async) ?? $tag;
        return $async . '<noscript>' . $tag . '</noscript>';
    }

    private function rewrite_link_tag(string $tag): string {
        if (!preg_match('/\shref\s*=\s*(["\'])(.*?)\1/is', $tag, $href)) {
            // href sans guillemets : rare, mais on ne laisse pas passer Google Fonts.
            if (!preg_match('/\shref\s*=\s*([^\s>]+)/i', $tag, $href)) return $tag;
            $href = [$href[0], '', $href[1]];
        }

        $url  = $this->normalize_url($href[2]);
        $host = strtolower((string) wp_parse_url($url, PHP_URL_HOST));

        if ($host === self::FONT_HOST) {
            return ''; // preconnect / dns-prefetch / preload d'un fichier de police Google
        }
        if ($host !== self::CSS_HOST) {
            return $tag;
        }

        $rels = preg_match('/\srel\s*=\s*(["\']?)([^"\'>]*)\1/i', $tag, $rel)
            ? preg_split('/\s+/', strtolower(trim($rel[2]))) : [];
        if (array_intersect($rels, self::HINT_RELS)) {
            return ''; // simple indice réseau vers fonts.googleapis.com
        }

        // Toute autre ressource de fonts.googleapis.com est une feuille de style
        // (/css, /css2, /icon?family=Material+Icons…) : on la localise.
        $local = $this->local_url($url);
        if ($local === null) {
            $this->mark_page_uncacheable();
            return '';
        }

        $quote = $href[1] !== '' ? $href[1] : '"';
        $new_href = ' href=' . $quote . esc_url($local) . $quote;
        $rewritten = str_replace($href[0], $new_href, $tag);

        // crossorigin inutile (et gênant) sur une ressource du même domaine.
        return preg_replace('/\scrossorigin(\s*=\s*(["\'])[^"\']*\2)?/i', '', $rewritten) ?? $rewritten;
    }

    /**
     * Une feuille a dû être retirée (téléchargement impossible pour l'instant) :
     * la page s'affiche avec ses polices de repli. On empêche les plugins de
     * cache de la figer dans cet état ; la visite suivante réessaiera.
     */
    private function mark_page_uncacheable(): void {
        if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE', true);
    }

    private function normalize_url(string $url): string {
        $url = trim(html_entity_decode($url, ENT_QUOTES | ENT_HTML5));
        if (str_starts_with($url, '//')) $url = 'https:' . $url;
        if (str_starts_with($url, 'http://')) $url = 'https://' . substr($url, 7);
        return $url;
    }

    /**
     * URL de la copie locale d'une feuille Google Fonts, téléchargée au besoin.
     * Null si la copie n'existe pas et ne peut pas être produite maintenant.
     */
    public function local_url(string $remote): ?string {
        if (array_key_exists($remote, $this->resolved)) {
            return $this->resolved[$remote];
        }

        $paths = $this->paths_for($remote);
        if ($paths === null) {
            return $this->resolved[$remote] = null;
        }
        [$dir, $url] = $paths;

        if (is_file($dir . '/fonts.css')) {
            return $this->resolved[$remote] = $url;
        }

        $fail_key = 'werocket_gf_fail_' . md5($remote);
        if (get_transient($fail_key) || $this->downloads_left <= 0) {
            return $this->resolved[$remote] = null;
        }
        $this->downloads_left--;
        $this->deadline ??= microtime(true) + self::TIME_BUDGET;

        if (!$this->download($remote, $dir)) {
            set_transient($fail_key, 1, self::RETRY_DELAY);
            return $this->resolved[$remote] = null;
        }

        return $this->resolved[$remote] = $url;
    }

    /** @return array{0: string, 1: string}|null [dossier, URL de fonts.css] */
    private function paths_for(string $remote): ?array {
        $uploads = wp_upload_dir(null, false);
        if (!empty($uploads['error']) || empty($uploads['basedir'])) return null;

        $key = substr(md5(self::CACHE_VERSION . '|' . $remote), 0, 16);
        $dir = trailingslashit($uploads['basedir']) . self::DIR . '/' . $key;
        $url = set_url_scheme(trailingslashit($uploads['baseurl']) . self::DIR . '/' . $key . '/fonts.css');

        return [$dir, $url];
    }

    private function download(string $remote, string $dir): bool {
        $css = $this->fetch($remote, self::MAX_CSS_BYTES);
        if ($css === null || stripos($css, '@font-face') === false) return false;

        preg_match_all('/url\(\s*(["\']?)(https:\/\/fonts\.gstatic\.com\/[^"\')\s]+)\1\s*\)/i', $css, $m);
        $font_urls = array_values(array_unique($m[2] ?? []));
        if ($font_urls === [] || count($font_urls) > self::MAX_FONT_FILES) return false;

        $tmp = $dir . '.tmp-' . wp_generate_password(8, false, false);
        if (!wp_mkdir_p($tmp)) return false;

        foreach ($font_urls as $font_url) {
            if (strtolower((string) wp_parse_url($font_url, PHP_URL_HOST)) !== self::FONT_HOST) {
                $this->remove_dir($tmp);
                return false;
            }
        }

        $bodies = $this->fetch_many($font_urls, self::MAX_FONT_BYTES);
        if ($bodies === null) {
            $this->remove_dir($tmp);
            return false;
        }

        $map = [];
        foreach ($bodies as $font_url => $body) {
            $ext = strtolower(pathinfo((string) wp_parse_url($font_url, PHP_URL_PATH), PATHINFO_EXTENSION));
            if (!in_array($ext, self::FONT_EXTENSIONS, true)) $ext = 'woff2';
            $file = substr(md5($font_url), 0, 16) . '.' . $ext;
            if (file_put_contents($tmp . '/' . $file, $body) === false) {
                $this->remove_dir($tmp);
                return false;
            }
            $map[$font_url] = $file;
        }

        $local_css = "/* WeRocket Tools — copie locale de {$remote} */\n" . strtr($css, $map);
        if (file_put_contents($tmp . '/fonts.css', $local_css) === false) {
            $this->remove_dir($tmp);
            return false;
        }

        if (is_dir($dir)) {
            // Une autre requête a terminé avant nous : on garde sa copie.
            $this->remove_dir($tmp);
            return is_file($dir . '/fonts.css');
        }
        if (!@rename($tmp, $dir)) { // phpcs:ignore WordPress.PHP.NoSilencedErrors
            $this->remove_dir($tmp);
            return is_file($dir . '/fonts.css');
        }
        return true;
    }

    private function fetch(string $url, int $max_bytes): ?string {
        $response = wp_safe_remote_get($url, [
            'timeout'             => self::TIMEOUT,
            'user-agent'          => self::USER_AGENT,
            'limit_response_size' => $max_bytes + 1,
            'redirection'         => 2,
        ]);
        if (is_wp_error($response) || (int) wp_remote_retrieve_response_code($response) !== 200) return null;

        $body = (string) wp_remote_retrieve_body($response);
        if ($body === '' || strlen($body) > $max_bytes) return null;
        return $body;
    }

    /**
     * Télécharge des fichiers en parallèle (par lots), dans le budget de temps.
     * Tout ou rien : null dès qu'un fichier manque.
     *
     * @param string[] $urls
     * @return array<string, string>|null URL → contenu
     */
    private function fetch_many(array $urls, int $max_bytes): ?array {
        $requests_class = class_exists('\\WpOrg\\Requests\\Requests') ? '\\WpOrg\\Requests\\Requests'
            : (class_exists('\\Requests') ? '\\Requests' : null);

        $bodies = [];
        foreach (array_chunk($urls, self::PARALLEL) as $chunk) {
            if ($this->deadline !== null && microtime(true) > $this->deadline) return null;

            if ($requests_class === null) {
                foreach ($chunk as $url) {
                    $body = $this->fetch($url, $max_bytes);
                    if ($body === null) return null;
                    $bodies[$url] = $body;
                }
                continue;
            }

            $batch = [];
            foreach ($chunk as $url) {
                $batch[$url] = ['url' => $url, 'type' => 'GET', 'headers' => ['User-Agent' => self::USER_AGENT]];
            }
            $responses = $requests_class::request_multiple($batch, [
                'timeout'          => self::TIMEOUT,
                'connect_timeout'  => 5,
                'useragent'        => self::USER_AGENT,
                'redirects'        => 2,
                'verify'           => ABSPATH . WPINC . '/certificates/ca-bundle.crt',
            ]);
            foreach ($chunk as $url) {
                $r = $responses[$url] ?? null;
                if (!is_object($r) || !isset($r->status_code, $r->body) || (int) $r->status_code !== 200) return null;
                $body = (string) $r->body;
                if ($body === '' || strlen($body) > $max_bytes) return null;
                $bodies[$url] = $body;
            }
        }
        return $bodies;
    }

    private function remove_dir(string $dir): void {
        foreach ((array) glob($dir . '/*') as $file) {
            if (is_string($file) && is_file($file)) @unlink($file); // phpcs:ignore WordPress.PHP.NoSilencedErrors
        }
        @rmdir($dir); // phpcs:ignore WordPress.PHP.NoSilencedErrors
    }
}
