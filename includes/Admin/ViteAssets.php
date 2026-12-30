<?php
/**
 * Vite Asset Helper — lit le manifest.json de build et enqueue les bons fichiers.
 * En dev (fichier dist/.hot présent), bascule sur le serveur Vite HMR.
 */

namespace WeRocket\Tools\Admin;

class ViteAssets {

    private static ?array $manifest = null;
    private static bool $module_filter_added = false;
    private static array $module_handles = [];
    private static array $enqueued_css = [];
    private static array $enqueued_chunks = [];
    private static array $footer_styles = [];

    private static function dist_url(): string {
        return WEROCKET_TOOLS_PLUGIN_URL . 'dist/';
    }

    private static function dist_path(): string {
        return WEROCKET_TOOLS_PLUGIN_DIR . 'dist/';
    }

    private static function is_dev(): bool {
        return file_exists(self::dist_path() . '.hot');
    }

    private static function dev_origin(): string {
        $hot = self::dist_path() . '.hot';
        if (file_exists($hot)) {
            $content = trim((string) file_get_contents($hot));
            return $content ?: 'http://localhost:5173';
        }
        return 'http://localhost:5173';
    }

    private static function manifest(): array {
        if (self::$manifest !== null) {
            return self::$manifest;
        }
        // dist/manifest.json en priorité : l'ancien emplacement dist/.vite/ est
        // un dossier caché que les clients FTP, outils de migration et certains
        // hébergeurs ignorent — le manifest disparaissait alors silencieusement
        // et l'admin restait blanc. Le second chemin couvre les anciens builds.
        $path = '';
        foreach (['manifest.json', '.vite/manifest.json'] as $candidate) {
            if (is_readable(self::dist_path() . $candidate)) {
                $path = self::dist_path() . $candidate;
                break;
            }
        }
        if ($path === '') {
            self::$manifest = [];
            return self::$manifest;
        }
        $decoded = json_decode((string) file_get_contents($path), true);
        self::$manifest = is_array($decoded) ? $decoded : [];
        return self::$manifest;
    }

    /**
     * Indique si un entry point peut être chargé (toujours vrai en dev HMR).
     * Permet d'afficher une erreur explicite plutôt qu'une page blanche
     * quand dist/ est absent ou incomplet sur le serveur.
     */
    public static function is_entry_available(string $entry): bool {
        return self::is_dev() || isset(self::manifest()['src/' . $entry]);
    }

    /**
     * Enqueue un entry point Vite (JS + CSS associé).
     *
     * @param string $entry  Chemin relatif à src/ (ex: "admin/main.tsx")
     * @param string $handle Handle WordPress pour cet asset
     * @param array  $deps   Dépendances WordPress supplémentaires
     * @param bool   $footer_css Styles en bas de page (site public) : voir enqueue_footer_style()
     */
    public static function enqueue_entry(string $entry, string $handle, array $deps = [], bool $footer_css = false): void {
        if (self::is_dev()) {
            self::enqueue_dev($entry, $handle, $deps);
            return;
        }
        self::enqueue_prod($entry, $handle, $deps, $footer_css);
    }

    private static function enqueue_dev(string $entry, string $handle, array $deps): void {
        $origin = self::dev_origin();

        if (!wp_script_is('vite-client', 'registered')) {
            wp_register_script('vite-client', $origin . '/@vite/client', [], null, false);
            wp_enqueue_script('vite-client');
            self::mark_as_module('vite-client');
        }

        $all_deps = array_merge(['vite-client'], $deps);
        wp_enqueue_script($handle, $origin . '/src/' . $entry, $all_deps, null, true);
        self::mark_as_module($handle);
    }

    private static function enqueue_prod(string $entry, string $handle, array $deps, bool $footer_css): void {
        $manifest = self::manifest();
        $key = 'src/' . $entry;

        if (!isset($manifest[$key])) {
            error_log(sprintf('[WeRocketTools] Entry Vite introuvable dans le manifest : %s (dist/ absent ou incomplet ?)', $key));
            return;
        }

        $chunk = $manifest[$key];

        // Enqueue CSS and JS chunks from the full import tree (récursif)
        $chunk_deps = [];
        self::collect_chunk_assets($chunk, $manifest, $chunk_deps, $footer_css);

        // Enqueue the main entry JS
        $all_deps = array_merge($deps, $chunk_deps);
        wp_enqueue_script($handle, self::dist_url() . $chunk['file'], $all_deps, null, true);
        self::mark_as_module($handle);
    }

    /**
     * Parcourt récursivement les imports pour enqueuer CSS + JS chunks.
     * Retourne les handles JS à utiliser comme dépendances.
     */
    private static function collect_chunk_assets(array $chunk, array $manifest, array &$js_deps, bool $footer_css): void {
        $file = $chunk['file'] ?? '';

        // Skip si déjà traité
        if (in_array($file, self::$enqueued_chunks, true)) {
            return;
        }
        self::$enqueued_chunks[] = $file;

        // CSS de ce chunk
        if (!empty($chunk['css'])) {
            foreach ($chunk['css'] as $css_file) {
                if (!in_array($css_file, self::$enqueued_css, true)) {
                    self::$enqueued_css[] = $css_file;
                    $css_handle = 'werocket-css-' . substr(md5($css_file), 0, 8);
                    if ($footer_css) {
                        self::enqueue_footer_style($css_handle, self::dist_url() . $css_file, null);
                    } else {
                        wp_enqueue_style($css_handle, self::dist_url() . $css_file, [], null);
                    }
                }
            }
        }

        // Imports (sous-chunks)
        if (!empty($chunk['imports'])) {
            foreach ($chunk['imports'] as $import_key) {
                if (!isset($manifest[$import_key])) {
                    continue;
                }
                $import_chunk = $manifest[$import_key];
                $import_handle = 'werocket-chunk-' . substr(md5($import_chunk['file']), 0, 8);

                if (!wp_script_is($import_handle, 'registered')) {
                    wp_register_script($import_handle, self::dist_url() . $import_chunk['file'], [], null, true);
                    self::mark_as_module($import_handle);
                }

                if (!in_array($import_handle, $js_deps, true)) {
                    $js_deps[] = $import_handle;
                }

                // Recurse pour les sous-sous-imports
                $sub_deps = [];
                self::collect_chunk_assets($import_chunk, $manifest, $sub_deps, $footer_css);
            }
        }
    }

    /**
     * Style d'un élément secondaire du site public (fenêtre cookies, avis) :
     * placé en bas de page, il ne retarde pas l'affichage du contenu. Le
     * navigateur attend ce style avant d'exécuter nos scripts différés
     * (modules) : le widget n'apparaît donc jamais sans son habillage.
     *
     * Imprimé directement dans wp_footer : un wp_enqueue_style() tardif serait
     * remonté dans le <head> par WordPress (wp_hoist_late_printed_styles, 6.9+).
     */
    public static function enqueue_footer_style(string $handle, string $url, ?string $version): void {
        wp_register_style($handle, $url, [], $version);
        if (!self::$footer_styles) {
            add_action('wp_footer', [self::class, 'print_footer_styles'], 4);
            // Widget rendu pendant wp_footer (fenêtre surgissante d'un builder) : juste avant les scripts.
            add_action('wp_footer', [self::class, 'print_footer_styles'], 19);
        }
        self::$footer_styles[] = $handle;
    }

    public static function print_footer_styles(): void {
        wp_print_styles(self::$footer_styles);
    }

    /** Page ouverte dans un éditeur visuel (Breakdance, Elementor, Divi…) ? */
    public static function is_visual_builder(): bool {
        foreach (['breakdance', 'breakdance_iframe', 'elementor-preview', 'fl_builder', 'et_fb', 'bricks'] as $param) {
            if (isset($_GET[$param])) return true; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        }
        return false;
    }

    private static function mark_as_module(string $handle): void {
        self::$module_handles[] = $handle;

        if (!self::$module_filter_added) {
            add_filter('script_loader_tag', [self::class, 'add_module_type_attr'], 10, 2);
            self::$module_filter_added = true;
        }
    }

    public static function add_module_type_attr(string $tag, string $handle): string {
        if (!in_array($handle, self::$module_handles, true)) {
            return $tag;
        }

        // Remplace type='text/javascript' ou ajoute type="module" si absent
        if (str_contains($tag, "type='text/javascript'") || str_contains($tag, 'type="text/javascript"')) {
            $tag = str_replace(["type='text/javascript'", 'type="text/javascript"'], 'type="module"', $tag);
        } else {
            $tag = str_replace('<script ', '<script type="module" ', $tag);
        }

        // Ajoute crossorigin si absent (nécessaire pour les modules)
        if (!str_contains($tag, 'crossorigin')) {
            $tag = str_replace(' src=', ' crossorigin src=', $tag);
        }

        return $tag;
    }
}
