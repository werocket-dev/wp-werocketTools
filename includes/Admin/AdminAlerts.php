<?php
/**
 * Problèmes bloquants affichés hors de la page du plugin, pour les
 * administrateurs : un bloc en tête de l'accueil WordPress, et une notice
 * d'une ligne sur les autres pages de l'admin. Ni l'un ni l'autre ne se
 * masque : ils disparaissent quand les problèmes sont corrigés.
 */

namespace WeRocket\Tools\Admin;

use WeRocket\Tools\Modules\ModuleManager;

class AdminAlerts {

    private const WIDGET_ID   = 'werocket_launch_blockers';
    private const FIX_ACTION  = 'werocket_site_fix';
    private const PLUGIN_PAGE = 'werocket-tools';

    private ModuleManager $module_manager;

    /** @var array<int, array<string, string>>|null */
    private ?array $alerts = null;

    public function __construct(ModuleManager $module_manager) {
        $this->module_manager = $module_manager;
    }

    public function init(): void {
        add_action('wp_dashboard_setup', [$this, 'register_widget']);
        add_action('admin_notices', [$this, 'render_notice']);
        add_action('admin_post_' . self::FIX_ACTION, [$this, 'handle_fix']);
    }

    public function register_widget(): void {
        if (!current_user_can('manage_options') || !$this->alerts()) {
            return;
        }
        wp_add_dashboard_widget(
            self::WIDGET_ID,
            esc_html__('WeRocket Tools · à corriger avant la mise en ligne', 'werocket-tools'),
            [$this, 'render_widget'],
            null,
            null,
            'normal',
            'high'
        );
    }

    public function render_widget(): void {
        $alerts = $this->alerts();
        ?>
        <style>
            #<?php echo esc_attr(self::WIDGET_ID); ?> { border-color: #d63638; border-left-width: 4px; }
            #<?php echo esc_attr(self::WIDGET_ID); ?> .postbox-header { background: #fcf0f1; }
            #<?php echo esc_attr(self::WIDGET_ID); ?> .postbox-header h2 { color: #8a2424; }
            .wr-blockers { margin: 0; }
            .wr-blockers li { display: flex; gap: 12px; align-items: flex-start; justify-content: space-between; padding: 12px 0; margin: 0; border-bottom: 1px solid #f0f0f1; }
            .wr-blockers li:last-child { border-bottom: 0; }
            .wr-blockers strong { display: block; color: #1d2327; }
            .wr-blockers span { display: block; color: #50575e; margin-top: 2px; }
            .wr-blockers .button { flex-shrink: 0; }
            .wr-blockers-foot { display: flex; justify-content: space-between; margin-top: 4px; color: #50575e; }
        </style>
        <ul class="wr-blockers">
            <?php foreach ($alerts as $alert): ?>
                <li>
                    <div>
                        <strong><?php echo esc_html($alert['title']); ?></strong>
                        <span><?php echo esc_html($alert['hint']); ?></span>
                    </div>
                    <a class="button button-primary" href="<?php echo esc_url($this->action_url($alert)); ?>">
                        <?php echo esc_html($alert['action']); ?>
                    </a>
                </li>
            <?php endforeach; ?>
        </ul>
        <p class="wr-blockers-foot">
            <span><?php esc_html_e('Ce bloc disparaît une fois les problèmes corrigés.', 'werocket-tools'); ?></span>
            <a href="<?php echo esc_url(admin_url('admin.php?page=' . self::PLUGIN_PAGE)); ?>"><?php esc_html_e('Ouvrir WeRocket Tools', 'werocket-tools'); ?></a>
        </p>
        <?php
    }

    public function render_notice(): void {
        if (!current_user_can('manage_options')) {
            return;
        }
        $screen = function_exists('get_current_screen') ? get_current_screen() : null;
        // L'accueil a son bloc, la page du plugin son bandeau : pas de doublon.
        if ($screen && ($screen->id === 'dashboard' || str_ends_with((string) $screen->id, '_page_' . self::PLUGIN_PAGE))) {
            return;
        }
        $count = count($this->alerts());
        if ($count === 0) {
            return;
        }
        printf(
            // « system-notice » sans « notice-error » : Admin and Site Enhancements range
            // sinon la notice dans son tiroir « Notifications », où elle passerait inaperçue.
            '<div class="notice system-notice werocket-blockers-notice" style="border-left-color:#d63638"><p><strong>WeRocket Tools :</strong> %s <a class="button button-small" style="margin-left:8px" href="%s">%s</a></p></div>',
            esc_html(sprintf(
                /* translators: %d: number of blocking problems */
                _n('%d problème bloque la mise en ligne du site.', '%d problèmes bloquent la mise en ligne du site.', $count, 'werocket-tools'),
                $count
            )),
            esc_url(admin_url('admin.php?page=' . self::PLUGIN_PAGE)),
            esc_html(_n('Voir le problème', 'Voir les problèmes', $count, 'werocket-tools'))
        );
    }

    /** Correction en un clic depuis l'accueil WordPress. */
    public function handle_fix(): void {
        if (!current_user_can('manage_options')) {
            wp_die(esc_html__('Permission refusée', 'werocket-tools'), '', ['response' => 403]);
        }
        $fix = sanitize_key((string) ($_GET['fix'] ?? ''));
        check_admin_referer(self::FIX_ACTION . '_' . $fix);

        $checks = new SiteChecks();
        if ($fix === 'disable_registration') {
            $checks->disable_registration();
        } elseif ($fix === 'regenerate_preview_link') {
            $checks->regenerate_preview_link();
        }
        wp_safe_redirect(wp_get_referer() ?: admin_url());
        exit;
    }

    /** @param array<string, string> $alert */
    private function action_url(array $alert): string {
        if (($alert['fix'] ?? '') !== '') {
            return wp_nonce_url(
                admin_url('admin-post.php?action=' . self::FIX_ACTION . '&fix=' . $alert['fix']),
                self::FIX_ACTION . '_' . $alert['fix']
            );
        }
        if (($alert['url'] ?? '') !== '') {
            return $alert['url'];
        }
        $args = ['page' => self::PLUGIN_PAGE];
        if (($alert['module'] ?? '') !== '') {
            $args['tab'] = $alert['module'];
        }
        if (($alert['section'] ?? '') !== '') {
            $args['section'] = $alert['section'];
        }
        return add_query_arg($args, admin_url('admin.php'));
    }

    /** @return array<int, array<string, string>> */
    private function alerts(): array {
        if ($this->alerts === null) {
            $this->alerts = (new DashboardStatus($this->module_manager))->blocking_alerts();
        }
        return $this->alerts;
    }
}
