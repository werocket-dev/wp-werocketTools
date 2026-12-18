<?php
/**
 * Problèmes bloquants affichés hors de la page du plugin, pour les
 * administrateurs : un bloc pleine largeur en tête de l'accueil WordPress, et une notice
 * d'une ligne sur les autres pages de l'admin. Ni l'un ni l'autre ne se
 * masque : ils disparaissent quand les problèmes sont corrigés.
 */

namespace WeRocket\Tools\Admin;

use WeRocket\Tools\Modules\ModuleManager;

class AdminAlerts {

    private const FIX_ACTION  = 'werocket_site_fix';
    private const PLUGIN_PAGE = 'werocket-tools';

    private ModuleManager $module_manager;

    /** @var array<int, array<string, string>>|null */
    private ?array $alerts = null;

    public function __construct(ModuleManager $module_manager) {
        $this->module_manager = $module_manager;
    }

    public function init(): void {
        add_action('admin_notices', [$this, 'render_notice']);
        add_action('admin_post_' . self::FIX_ACTION, [$this, 'handle_fix']);
    }

    public function render_notice(): void {
        if (!current_user_can('manage_options')) {
            return;
        }
        $screen = function_exists('get_current_screen') ? get_current_screen() : null;
        // La page du plugin a son propre bandeau : pas de doublon.
        if ($screen && str_ends_with((string) $screen->id, '_page_' . self::PLUGIN_PAGE)) {
            return;
        }
        if (!$this->alerts()) {
            return;
        }
        // Accueil : le bloc détaillé, pleine largeur au-dessus des widgets (un widget
        // serait rangé dans une colonne et pourrait être masqué par « Options de l'écran »).
        if ($screen && $screen->id === 'dashboard') {
            $this->render_block();
            return;
        }
        $count = count($this->alerts());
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

    private function render_block(): void {
        ?>
        <style>
            .wr-blockers-box { padding: 0; border: 1px solid #d63638; border-left-width: 4px; background: #fff; }
            .wr-blockers-box h2 { margin: 0; padding: 10px 16px; font-size: 14px; line-height: 1.4; color: #8a2424; background: #fcf0f1; border-bottom: 1px solid #f0d0d2; }
            .wr-blockers { margin: 0; padding: 0 16px; }
            .wr-blockers li { display: flex; gap: 16px; align-items: center; justify-content: space-between; padding: 12px 0; margin: 0; border-bottom: 1px solid #f0f0f1; }
            .wr-blockers li:last-child { border-bottom: 0; }
            .wr-blockers strong { display: block; color: #1d2327; }
            .wr-blockers span { display: block; color: #50575e; margin-top: 2px; }
            .wr-blockers .button { flex-shrink: 0; }
            .wr-blockers-box .wr-blockers-foot { display: flex; justify-content: space-between; gap: 12px; margin: 0; padding: 10px 16px; color: #50575e; border-top: 1px solid #f0f0f1; }
            @media (max-width: 600px) { .wr-blockers li { flex-direction: column; align-items: flex-start; } }
        </style>
        <!-- « system-notice » sans « notice-error » : voir render_notice(). -->
        <div class="notice system-notice wr-blockers-box">
            <h2><?php esc_html_e('WeRocket Tools · à corriger avant la mise en ligne', 'werocket-tools'); ?></h2>
            <ul class="wr-blockers">
                <?php foreach ($this->alerts() as $alert): ?>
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
        </div>
        <?php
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
        } elseif ($fix === 'regenerate_login_url') {
            $checks->regenerate_login_url();
            wp_safe_redirect(admin_url('admin.php?page=werocket-tools&tab=security'));
            exit;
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
