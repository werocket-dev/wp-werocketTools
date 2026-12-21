<?php
/**
 * Module Rétractation — orchestrateur.
 *
 * Formulaire de rétractation en ligne (obligation B2C, ~2026).
 * Le module enregistre la demande, envoie un AR sur support durable
 * (email), notifie le marchand et trace la demande sur la commande.
 *
 * AUCUN remboursement automatique. Le remboursement reste manuel.
 */

namespace WeRocket\Tools\Modules\Retractation;

use WeRocket\Tools\Modules\AbstractModule;

class RetractationModule extends AbstractModule {

    protected string $id = 'retractation';
    protected string $name = 'Rétractation';
    protected string $description = 'Formulaire de rétractation en ligne pour la vente aux particuliers (obligation 2026), avec accusé de réception.';
    protected string $icon = '<svg class="w-6 h-6 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6-6m-6 6l6 6"/></svg>';
    protected string $option_key = 'werocket_retractation_settings';

    public function init(): void {
        // Compat WooCommerce : graceful degradation si WC absent.
        if (!class_exists('WooCommerce')) {
            add_action('admin_notices', [$this, 'render_woocommerce_missing_notice']);
            return;
        }

        // Crée / migre la table custom si nécessaire (version-checked).
        Install::maybe_run();

        $repository = new Repository();

        // Frontend (endpoint My Account + shortcode + handler PRG).
        (new Frontend($repository))->init();

        // Emails (enregistre WC_Email + dispatch sur l'action wr_retractation_received).
        (new Emails($repository))->init();

        // RGPD — exporter + eraser (anonymisation).
        (new Privacy($repository))->init();

        if (is_admin()) {
            (new Admin($repository))->init();
        }
    }

    public function render_settings(): void {}

    /**
     * Logo en tête des emails : celui choisi pour le module, sinon celui
     * d'Infos société (même module inactif), sinon '' (nom du site en texte).
     */
    public static function email_logo_url(array $settings): string {
        $own = (string) ($settings['email_logo_url'] ?? '');
        return $own !== '' ? $own : self::company_logo_url();
    }

    private static function company_logo_url(): string {
        $company = get_option('werocket_company_info_settings', []);
        $id  = (int) (is_array($company) ? ($company['logo_id'] ?? 0) : 0);
        $url = $id > 0 ? wp_get_attachment_image_url($id, 'full') : false;
        return is_string($url) ? $url : '';
    }

    /** Réglages + valeurs calculées en lecture seule pour l'écran de réglages. */
    public function get_admin_settings(): array {
        return $this->get_settings() + [
            'account_url'      => function_exists('wc_get_account_endpoint_url')
                ? wc_get_account_endpoint_url(Frontend::ENDPOINT_QUERY_VAR)
                : '',
            'company_logo_url' => self::company_logo_url(),
        ];
    }

    protected function get_default_settings(): array {
        return [
            'page_title'         => __('Demande de rétractation', 'werocket-tools'),
            'endpoint_slug'      => 'retractation',
            'merchant_notify'    => true,
            'merchant_email'     => '', // si vide => admin_email
            'show_legal_notice'  => true,
            'frontend_color'     => '#0F766E',
            'email_color'        => '#0F766E',
            'email_bg_color'     => '#FAF8F4',
            'email_surface_color' => '#FFFFFF',
            'email_logo_id'      => 0,
            'email_logo_url'     => '',
        ];
    }

    protected function sanitize_settings(array $data): array {
        return [
            'page_title'        => sanitize_text_field($data['page_title'] ?? __('Demande de rétractation', 'werocket-tools')),
            'endpoint_slug'     => sanitize_title($data['endpoint_slug'] ?? 'retractation'),
            'merchant_notify'   => !empty($data['merchant_notify']),
            'merchant_email'    => is_email($data['merchant_email'] ?? '') ? sanitize_email($data['merchant_email']) : '',
            'show_legal_notice' => !empty($data['show_legal_notice']),
            'frontend_color'      => self::sanitize_hex_color($data['frontend_color'] ?? '#0F766E', '#0F766E'),
            'email_color'         => self::sanitize_hex_color($data['email_color'] ?? '#0F766E', '#0F766E'),
            'email_bg_color'      => self::sanitize_hex_color($data['email_bg_color'] ?? '#FAF8F4', '#FAF8F4'),
            'email_surface_color' => self::sanitize_hex_color($data['email_surface_color'] ?? '#FFFFFF', '#FFFFFF'),
            'email_logo_id'       => absint($data['email_logo_id'] ?? 0),
            'email_logo_url'      => esc_url_raw($data['email_logo_url'] ?? ''),
        ];
    }

    public function render_woocommerce_missing_notice(): void {
        echo '<div class="notice notice-warning"><p>';
        esc_html_e('Le module Rétractation de WeRocket Tools nécessite WooCommerce 8.2+.', 'werocket-tools');
        echo '</p></div>';
    }

}
