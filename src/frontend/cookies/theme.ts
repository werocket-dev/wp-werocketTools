import type { CSSProperties } from 'react'
import { brandColors } from '@/lib/brand-color'
import type { CookiesSettings } from '@/lib/types'

/** Couleur principale des réglages globaux de Breakdance, présente sur chaque page. */
const SITE_COLOR_VARIABLE = '--bde-brand-primary-color'

/** Liens, icônes et interrupteurs : --accent-text s'il est défini, sinon la couleur principale. */
export const ACCENT_TEXT = 'text-[color:var(--accent-text,var(--primary))]'
export const ACCENT_SWITCH =
  'data-checked:border-[color:var(--accent-text,var(--primary))] data-checked:bg-[color:var(--accent-text,var(--primary))]'

/**
 * Couleurs choisies dans les réglages, en variables CSS. À poser sur le bandeau
 * ET sur chaque DialogContent : Radix monte les fenêtres directement sous
 * <body>, hors du bandeau, elles n'héritent donc pas de ses variables.
 */
export function cookiesThemeStyle(config: CookiesSettings): CSSProperties | undefined {
  if (config.theme === 'site') {
    const colors = brandColors(getComputedStyle(document.documentElement).getPropertyValue(SITE_COLOR_VARIABLE))
    if (!colors) return undefined // pas de Breakdance ou pas de couleur : thème clair
    return {
      ['--primary' as never]: colors.primary,
      ['--primary-foreground' as never]: colors.onPrimary,
      ['--accent-text' as never]: colors.accent,
      ['--ring' as never]: colors.accent,
    }
  }
  if (config.theme !== 'custom') return undefined
  return {
    ['--primary' as never]: config.color_primary,
    ['--primary-foreground' as never]: '#ffffff',
    ['--background' as never]: config.color_background,
    ['--card' as never]: config.color_background,
    ['--popover' as never]: config.color_background,
    ['--foreground' as never]: config.color_text,
    ['--card-foreground' as never]: config.color_text,
    ['--popover-foreground' as never]: config.color_text,
    ['--muted-foreground' as never]: config.color_text_secondary,
    ['--border' as never]: config.color_border,
    ['--input' as never]: config.color_border,
    ['--ring' as never]: config.color_primary,
  }
}

/** Mêmes couleurs pour l'encart des contenus bloqués (Google Maps), affiché par Klaro dans la page. */
export function applyPlaceholderColors(style: CSSProperties | undefined): void {
  if (!style) return
  const vars = style as Record<string, string>
  const root = document.documentElement.style
  root.setProperty('--werocket-cookies-primary', vars['--primary'])
  root.setProperty('--werocket-cookies-on-primary', vars['--primary-foreground'])
}
