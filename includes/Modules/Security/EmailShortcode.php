<?php
/**
 * Shortcode [obfuscate email="contact@exemple.fr"] : affiche une adresse email
 * illisible pour les robots qui collectent les adresses (chaque caractère est
 * encodé), sans changement pour le visiteur.
 *
 * Même nom et mêmes attributs que le shortcode d'Admin and Site Enhancements,
 * pour que les pages qui l'utilisent déjà continuent de fonctionner sans ASE :
 * email, text (texte affiché à la place de l'adresse), display (newline|inline),
 * class, subject et link (yes|mailto : adresse cliquable).
 */

namespace WeRocket\Tools\Modules\Security;

class EmailShortcode {

    public const TAG = 'obfuscate';

    public function register(): void {
        add_shortcode(self::TAG, [$this, 'render']);
        // Les widgets texte n'interprètent pas les shortcodes par défaut (ASE faisait de même)
        add_filter('widget_text', 'do_shortcode');
    }

    public function render($atts): string {
        $atts = shortcode_atts([
            'email'   => '',
            'subject' => '',
            'text'    => '',
            'display' => 'newline',
            'link'    => 'no',
            'class'   => '',
        ], $atts, self::TAG);

        $email = sanitize_email((string) $atts['email']);
        if (!is_email($email)) {
            return '';
        }

        $label = $atts['text'] !== '' ? esc_html((string) $atts['text']) : antispambot($email);
        $display = $atts['display'] === 'inline' ? 'inline' : 'block';

        if (in_array($atts['link'], ['yes', 'mailto'], true)) {
            $href = 'mailto:' . antispambot($email);
            if ($atts['subject'] !== '') {
                $href .= '?subject=' . rawurlencode(sanitize_text_field((string) $atts['subject']));
            }
            $label = '<a href="' . $href . '">' . $label . '</a>';
        }

        return sprintf(
            '<span class="%s" style="display:%s">%s</span>',
            esc_attr(sanitize_text_field((string) $atts['class'])),
            $display,
            $label
        );
    }
}
