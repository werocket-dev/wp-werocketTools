/**
 * Briques de formulaire communes à toutes les pages de réglages.
 * Une seule version de chaque : mêmes espacements, mêmes libellés, mêmes comportements.
 */
import { useId, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { IconCheck, IconClipboard, IconPhoto, IconRestore, IconTrash } from '@tabler/icons-react'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { openMediaPicker, type WpMediaAttachment } from '@/lib/wp-media'
import { cn } from '@/lib/utils'
import { copyToClipboard } from '@/lib/clipboard'

/** Bloc de réglages : une carte avec titre, explication et éventuelle action à droite. */
export function Section({ title, description, action, children, className, contentClassName }: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="font-semibold">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className={cn('space-y-4', contentClassName)}>{children}</CardContent>
    </Card>
  )
}

/** Champ libellé + contrôle + aide facultative. Passer `htmlFor` pour relier le libellé au champ. */
export function Field({ label, hint, htmlFor, children, className }: {
  label: ReactNode
  hint?: ReactNode
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Ligne interrupteur : libellé (+ explication) à gauche, interrupteur à droite, toute la ligne cliquable. */
export function SwitchRow({ label, description, checked, onChange, disabled }: {
  label: ReactNode
  description?: ReactNode
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <label htmlFor={id} className={cn('min-w-0 flex-1', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span>}
      </label>
      <Switch id={id} checked={!!checked} onCheckedChange={onChange} disabled={disabled} className="mt-0.5 shrink-0" />
    </div>
  )
}

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

/**
 * Sélecteur de couleur (pastille + code). Avec `fallback`, une valeur vide
 * signifie « couleur par défaut » (badge Auto) et un bouton permet d'y revenir.
 */
export function ColorField({ label, description, icon, value, onChange, fallback }: {
  label: ReactNode
  description?: ReactNode
  icon?: ReactNode
  value: string
  onChange: (value: string) => void
  /** Couleur montrée quand la valeur est vide (mode « Auto »). */
  fallback?: string
}) {
  const id = useId()
  const current = value ?? ''
  const isAuto = fallback !== undefined && current === ''
  const swatch = HEX.test(current) ? current : (fallback ?? '#000000')

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon}
        {label}
        {isAuto && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] tracking-wide uppercase">Auto</span>}
      </Label>
      {description && <p className="text-[11px] leading-relaxed text-muted-foreground">{description}</p>}
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={swatch}
          onChange={e => onChange(e.target.value)}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-background p-0.5"
          aria-label={typeof label === 'string' ? `${label} : choisir la couleur` : 'Choisir la couleur'}
        />
        <Input
          id={id}
          value={current}
          onChange={e => onChange(e.target.value)}
          placeholder={fallback !== undefined ? `Par défaut (${fallback})` : '#000000'}
          className="flex-1 font-mono text-sm"
          aria-invalid={current !== '' && !HEX.test(current)}
        />
        {fallback !== undefined && !isAuto && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange('')}
            title="Revenir à la couleur par défaut"
            aria-label="Revenir à la couleur par défaut"
            className="shrink-0 px-2"
          >
            <IconRestore className="size-3.5" />
          </Button>
        )}
      </div>
    </div>
  )
}

/** Choix d'une image dans la médiathèque WordPress, avec aperçu, Remplacer et Retirer. */
export function MediaField({ url, onChange, pickerTitle, pickLabel = 'Choisir une image dans la médiathèque', alt = '' }: {
  url: string
  /** Reçoit l'image choisie, ou `null` quand on la retire. */
  onChange: (attachment: WpMediaAttachment | null) => void
  pickerTitle: string
  pickLabel?: string
  alt?: string
}) {
  async function pick() {
    try {
      onChange(await openMediaPicker({ title: pickerTitle, button: { text: 'Utiliser cette image' } }))
    } catch (e) {
      // Fermer la médiathèque sans choisir n'est pas une erreur.
      if (e instanceof Error && /annul|cancel|closed/i.test(e.message)) return
      toast.error('Impossible d\'ouvrir la médiathèque', { description: e instanceof Error ? e.message : undefined })
    }
  }

  if (!url) {
    return (
      <Button type="button" variant="outline" onClick={pick} className="w-full gap-1.5 sm:w-auto">
        <IconPhoto className="size-3.5" />
        {pickLabel}
      </Button>
    )
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/40 ring-1 ring-border">
        <img src={url} alt={alt} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-xs text-muted-foreground">{url.split('/').pop()}</p>
        <div className="mt-2 flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={pick} className="gap-1.5">
            <IconPhoto className="size-3.5" />
            Remplacer
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(null)}
            className="gap-1.5 text-muted-foreground hover:text-destructive"
          >
            <IconTrash className="size-3.5" />
            Retirer
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Shortcode cliquable : un clic le copie dans le presse-papier. */
export function ShortcodeClipboard({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    if (!(await copyToClipboard(code))) {
      toast.error('Impossible de copier')
      return
    }
    setCopied(true)
    toast.success('Shortcode copié dans le presse-papier')
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Copier le shortcode"
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/70 text-xs font-mono text-foreground/80 transition-all ring-1 ring-border"
    >
      {code}
      {copied
        ? <IconCheck size={13} className="text-primary shrink-0" />
        : <IconClipboard size={13} className="text-muted-foreground shrink-0" />}
    </button>
  )
}
