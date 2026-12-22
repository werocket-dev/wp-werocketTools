<?php
/**
 * Module « Contenus » : dupliquer un contenu et ordonner les pages par
 * glisser-déposer (reprend ces fonctions d'Admin and Site Enhancements).
 *
 * Tant qu'ASE gère encore une fonction, l'équivalent ici reste en veille.
 */

namespace WeRocket\Tools\Modules\Content;

use WeRocket\Tools\Modules\AbstractModule;
use WeRocket\Tools\Modules\Security\SecurityModule;

class ContentModule extends AbstractModule {

    protected string $id = 'content';
    protected string $name = 'Contenus';
    protected string $description = 'Dupliquer une page ou un article, et ranger les pages par glisser-déposer.';
    protected string $icon = '';
    protected string $option_key = 'werocket_content_settings';

    private const MIGRATED_OPTION = 'werocket_content_migrated';

    public function __construct() {
        self::migrate_from_ase();
    }

    public function init(): void {
        $s = $this->get_settings();
        if (!empty($s['duplication_enabled']) && !SecurityModule::ase_handles('enable_duplication')) {
            (new Duplicator())->register();
        }
        if (!empty($s['order_enabled']) && $s['order_post_types'] && !SecurityModule::ase_handles('content_order')) {
            (new PageOrder($s['order_post_types']))->register();
        }
    }

    public function render_settings(): void {}

    protected function get_default_settings(): array {
        return [
            'duplication_enabled' => true,
            'order_enabled'       => true,
            'order_post_types'    => ['page'],
        ];
    }

    protected function sanitize_settings(array $data): array {
        $types = array_values(array_filter(
            array_map('sanitize_key', (array) ($data['order_post_types'] ?? [])),
            static fn ($t) => $t !== '' && $t !== 'attachment'
        ));
        return [
            'duplication_enabled' => !empty($data['duplication_enabled']),
            'order_enabled'       => !empty($data['order_enabled']),
            'order_post_types'    => array_values(array_unique($types)),
        ];
    }

    public function get_admin_settings(): array {
        $types = [];
        foreach (get_post_types(['show_ui' => true], 'objects') as $type) {
            if (in_array($type->name, ['attachment', 'wp_block', 'wp_navigation', 'wp_template', 'wp_template_part'], true)) {
                continue;
            }
            $types[] = ['name' => $type->name, 'label' => $type->labels->name];
        }
        return $this->get_settings() + [
            'available_post_types' => $types,
            'ase_duplication'      => SecurityModule::ase_handles('enable_duplication'),
            'ase_order'            => SecurityModule::ase_handles('content_order'),
        ];
    }

    /** Reprend une fois les types triés dans ASE ; active le module si ASE servait à ça. */
    private static function migrate_from_ase(): void {
        if (get_option(self::MIGRATED_OPTION) || !SecurityModule::ase_active()) {
            return;
        }
        $ase = get_option('admin_site_enhancements', []);
        $ase = is_array($ase) ? $ase : [];
        $own = get_option('werocket_content_settings', []);
        $own = is_array($own) ? $own : [];
        $activate = !empty($ase['enable_duplication']);
        if (!empty($ase['content_order']) && is_array($ase['content_order_for'] ?? null)) {
            $types = array_keys(array_filter($ase['content_order_for']));
            if ($types) {
                $own['order_enabled'] = true;
                $own['order_post_types'] = array_values(array_map('sanitize_key', $types));
                update_option('werocket_content_settings', $own);
                $activate = true;
            }
        }
        if ($activate) {
            $options = get_option('werocket_tools_options', []);
            $options = is_array($options) ? $options : [];
            $options['active_modules']['content'] = true;
            update_option('werocket_tools_options', $options);
        }
        update_option(self::MIGRATED_OPTION, time(), false);
    }
}
