<?php
/**
 * Range les avis des extensions derrière un bouton de la barre d'admin.
 *
 * Restent en place : les alertes WeRocket (« system-notice ») et les messages
 * qui répondent à une action (« Réglages enregistrés »). Les avis sont encadrés
 * par deux repères vides, jamais par un bloc ouvert : une extension au HTML mal
 * fermé ne peut pas faire disparaître la page.
 */

namespace WeRocket\Tools\Modules\Administration;

class NoticesDrawer {

    private const HOOKS = ['admin_notices', 'all_admin_notices'];

    public function register(): void {
        add_action('admin_bar_menu', [$this, 'button'], 5);
        add_action('admin_head', [$this, 'styles']);
        foreach (self::HOOKS as $hook) {
            add_action($hook, static function () use ($hook): void {
                printf('<i hidden id="wr-%s-start"></i>', esc_attr($hook));
            }, PHP_INT_MIN);
            add_action($hook, function () use ($hook): void {
                $this->collect($hook);
            }, PHP_INT_MAX);
        }
    }

    public function button(\WP_Admin_Bar $bar): void {
        if (!is_admin()) {
            return;
        }
        $bar->add_node([
            'id'     => 'werocket-notices',
            'parent' => 'top-secondary',
            'title'  => esc_html__('Avis', 'werocket-tools') . ' <span class="wr-notices-count"></span>',
            'href'   => '#wr-notices-drawer',
            'meta'   => ['class' => 'wr-notices-empty'],
        ]);
    }

    public function styles(): void {
        ?>
        <style id="wr-notices-css">
            #wpadminbar .wr-notices-empty { display: none; }
            #wpadminbar .wr-notices-count { display: inline-block; min-width: 18px; padding: 0 5px; border-radius: 9px; background: #d63638; color: #fff; font-size: 11px; line-height: 18px; text-align: center; box-sizing: border-box; }
            #wr-notices-drawer { position: fixed; z-index: 99998; top: 32px; right: 0; bottom: 0; width: min(480px, 100vw); overflow: auto; box-sizing: border-box; padding: 16px 20px; background: #f0f0f1; box-shadow: -4px 0 24px rgba(0, 0, 0, .2); }
            #wr-notices-drawer[hidden] { display: none; }
            #wr-notices-drawer > .wr-notices-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
            #wr-notices-drawer h2 { margin: 0; }
            #wr-notices-drawer .notice, #wr-notices-drawer .updated, #wr-notices-drawer .error, #wr-notices-drawer .update-nag { display: block; float: none; margin: 0 0 12px; }
            @media (max-width: 782px) { #wr-notices-drawer { top: 46px; } #wpadminbar li#wp-admin-bar-werocket-notices:not(.wr-notices-empty) { display: block; } }
        </style>
        <?php
    }

    private function collect(string $hook): void {
        printf('<i hidden id="wr-%s-end"></i>', esc_attr($hook));
        ?>
        <script>
        (function (start, end) {
            var button = document.getElementById('wp-admin-bar-werocket-notices');
            if (!button || !start || !end || start.parentNode !== end.parentNode) return;
            var link = button.querySelector('a');
            var drawer = document.getElementById('wr-notices-drawer');
            if (!drawer) {
                drawer = document.createElement('div');
                drawer.id = 'wr-notices-drawer';
                drawer.hidden = true;
                drawer.setAttribute('role', 'region');
                drawer.setAttribute('aria-label', <?php echo wp_json_encode(__('Avis des extensions', 'werocket-tools')); ?>);
                drawer.innerHTML = '<div class="wr-notices-head"><h2></h2><button type="button" class="button"></button></div>';
                drawer.querySelector('h2').textContent = drawer.getAttribute('aria-label');
                var close = drawer.querySelector('button');
                close.textContent = <?php echo wp_json_encode(__('Fermer', 'werocket-tools')); ?>;
                var toggle = function (open) {
                    drawer.hidden = !open;
                    link.setAttribute('aria-expanded', String(open));
                    (open ? close : link).focus();
                };
                link.setAttribute('role', 'button');
                link.setAttribute('aria-expanded', 'false');
                link.setAttribute('aria-controls', drawer.id);
                link.addEventListener('click', function (e) { e.preventDefault(); toggle(drawer.hidden); });
                close.addEventListener('click', function () { toggle(false); });
                document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !drawer.hidden) toggle(false); });
                start.parentNode.insertBefore(drawer, start);
            }
            var node = start.nextElementSibling, moved = [];
            while (node && node !== end) {
                if (node.matches('.notice, .updated, .error, .update-nag') && !node.matches('.system-notice, .settings-error, #message')) moved.push(node);
                node = node.nextElementSibling;
            }
            moved.forEach(function (n) {
                n.classList.add('inline'); // sinon WordPress le replace sous le titre de la page
                drawer.appendChild(n);
            });
            var count = drawer.querySelectorAll(':scope > .inline').length;
            if (count) {
                button.classList.remove('wr-notices-empty');
                button.querySelector('.wr-notices-count').textContent = count;
            }
        })(document.getElementById('wr-<?php echo esc_js($hook); ?>-start'), document.getElementById('wr-<?php echo esc_js($hook); ?>-end'));
        </script>
        <?php
    }
}
