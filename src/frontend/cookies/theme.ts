import type { CSSProperties } from 'react'
import type { CookiesSettings } from '@/lib/types'

/**
 * Couleurs choisies dans les réglages, en variables CSS. À poser sur le bandeau
 * ET sur chaque DialogContent : Radix monte les fenêtres directement sous
 * <body>, hors du bandeau, elles n'héritent donc pas de ses variables.
 */
export function cookiesThemeStyle(config: CookiesSettings): CSSProperties | undefined {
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
