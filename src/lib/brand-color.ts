/** Couleurs dérivées de la couleur principale du site, toujours lisibles sur fond blanc. */
export interface BrandColors {
  /** Fond des boutons. */
  primary: string
  /** Texte des boutons : blanc ou noir. */
  onPrimary: string
  /** Liens, icônes et interrupteurs sur fond blanc : foncée si besoin. */
  accent: string
}

type Rgb = [number, number, number]

/** Contraste minimal d'un texte (WCAG AA). */
const MIN_CONTRAST = 4.5
/** En dessous, un bouton ne se distingue plus du fond blanc. */
const MIN_BUTTON_CONTRAST = 1.3
const WHITE: Rgb = [255, 255, 255]

/** Toute couleur CSS (hex, hsl, oklch, nom…) → RVB sur fond blanc. Null si elle n'est pas valide. */
function toRgb(color: string): Rgb | null {
  const value = color.trim()
  if (!value || !CSS.supports('color', value) || /^(inherit|initial|unset|revert|revert-layer|currentcolor|transparent)$|var\(/i.test(value)) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 1, 1)
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(v => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const css = (rgb: Rgb): string => `rgb(${rgb.join(', ')})`

export function brandColors(color: string): BrandColors | null {
  const rgb = toRgb(color)
  if (!rgb || contrast(rgb, WHITE) < MIN_BUTTON_CONTRAST) return null

  let accent = rgb
  for (let keep = 0.95; contrast(accent, WHITE) < MIN_CONTRAST; keep -= 0.05) {
    accent = rgb.map(v => Math.round(v * keep)) as Rgb
  }
  return {
    primary: css(rgb),
    onPrimary: contrast(rgb, WHITE) >= MIN_CONTRAST ? '#ffffff' : '#000000',
    accent: css(accent),
  }
}
