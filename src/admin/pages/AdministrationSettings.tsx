import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import {
  IconArrowDown, IconArrowUp, IconEye, IconEyeOff, IconGripVertical, IconInfoCircle, IconLock, IconPlus, IconPuzzle, IconRestore, IconX,
} from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { api } from '@/lib/api'
import {
  OWN_SLUG, defaultEntries, mergeEntries, originalMenu, previewMenu, type MenuEntry, type OriginalMenu,
} from '@/lib/admin-menu'
import { cn } from '@/lib/utils'
import { Spinner } from '../components/Spinner'
import { Section, SwitchRow } from '../components/form'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'

const FORM_ID = 'wr-form-administration'

type ComfortKey = 'notices_drawer' | 'hide_admin_bar' | 'taxonomy_filters' | 'media_infinite' | 'login_menu_items'
type FormValues = Record<ComfortKey, boolean> & { menu_items: MenuEntry[]; agency_users: number[] }
interface Computed {
  administrators: { id: number; name: string; email: string; auto: boolean }[]
  ase_menu: boolean
  ase: Record<ComfortKey, boolean>
}
type Settings = FormValues & Computed

const COMFORT: { key: ComfortKey; label: string; description: string }[] = [
  { key: 'notices_drawer', label: 'Ranger les avis des extensions', description: 'Regroupés derrière un bouton « Avis » en haut de l\'écran. Les alertes WeRocket restent visibles.' },
  { key: 'hide_admin_bar', label: 'Cacher la barre d\'admin sur le site', description: 'Pour les comptes qui ne gèrent pas tout le contenu : clients de la boutique, abonnés, auteurs.' },
  { key: 'taxonomy_filters', label: 'Filtrer les listes par catégorie', description: 'Une liste déroulante par catégorie ou étiquette au-dessus des contenus.' },
  { key: 'media_infinite', label: 'Défilement continu des médias', description: 'La médiathèque se charge en descendant, sans bouton « Charger plus ».' },
  { key: 'login_menu_items', label: 'Lien Connexion / Déconnexion', description: 'À ajouter dans Apparence → Menus : il change selon que le visiteur est connecté.' },
]

function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl bg-muted px-4 py-3 text-[13px] text-muted-foreground">
      <IconInfoCircle className="mt-0.5 size-[18px] shrink-0" />
      <div>{children}</div>
    </div>
  )
}

function MenuIcon({ icon }: { icon: string }) {
  if (icon.startsWith('dashicons-')) return <span className={cn('dashicons shrink-0 text-muted-foreground', icon)} aria-hidden />
  // Les images de menu sont souvent blanches : le masque leur donne la couleur du texte.
  if (icon) {
    const mask = `url("${icon}") center / contain no-repeat`
    return <span className="mx-px size-[18px] shrink-0 bg-muted-foreground" style={{ mask, WebkitMask: mask }} aria-hidden />
  }
  return <IconPuzzle className="size-5 shrink-0 text-muted-foreground" aria-hidden />
}

export function AdministrationSettings() {
  const [computed, setComputed] = useState<Computed | null>(null)
  const { handleSubmit, reset, watch, setValue, getValues } = useForm<FormValues>()
  const values = watch()
  const { dirty, markClean } = useDirtyTracker(values)
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)
  const original = useMemo(originalMenu, [])
  const saved = useRef<MenuEntry[]>([])

  const apply = useCallback((s: Settings) => {
    const { administrators, ase_menu, ase, ...form } = s
    const menu_items = mergeEntries(form.menu_items, original)
    saved.current = menu_items
    reset({ ...form, menu_items })
    setComputed({ administrators, ase_menu, ase })
    markClean()
  }, [reset, markClean, original])

  useEffect(() => {
    api.get<{ settings: Settings }>('/settings/administration')
      .then(r => apply(r.settings))
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
  }, [apply])

  // Le vrai menu suit les modifications ; quitter la page sans enregistrer le remet en place.
  const entries = values.menu_items
  const idle = computed?.ase_menu ?? true
  useEffect(() => {
    if (entries && !idle) previewMenu(entries, original, true)
  }, [entries, original, idle])
  useEffect(() => {
    if (idle) return
    return () => previewMenu(saved.current, original, true)
  }, [original, idle])

  async function onSubmit(data: FormValues) {
    await runSave(async () => {
      // Menu identique à celui de WordPress : rien à enregistrer, il reste libre d'évoluer.
      const untouched = JSON.stringify(data.menu_items) === JSON.stringify(defaultEntries(original))
      const res = await api.put<{ settings: Settings }>('/settings/administration', {
        settings: { ...data, menu_items: untouched ? [] : data.menu_items },
      })
      apply(res.settings)
    }, 'Réglages de l\'administration enregistrés')
  }

  if (!computed || !entries) return <Spinner />

  const setEntries = (next: MenuEntry[]) => setValue('menu_items', next)
  const agency = values.agency_users ?? []

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
      <Section
        title="Organisation du menu"
        description="Glissez pour ranger, cliquez sur un nom pour le changer. Le menu à gauche suit en direct."
        action={!idle && (
          <Button type="button" variant="outline" size="sm" onClick={() => setEntries(defaultEntries(original))}>
            <IconRestore className="size-3.5" />
            Ordre d'origine
          </Button>
        )}
      >
        {idle ? (
          <Notice>Admin and Site Enhancements organise encore le menu sur ce site. Son ordre et ses noms sont déjà copiés ici : ils prendront le relais quand vous le désactiverez.</Notice>
        ) : original.length ? (
          <MenuList entries={entries} original={original} onChange={setEntries} latest={() => getValues('menu_items')} />
        ) : (
          <Notice>La liste des menus n'a pas pu être lue. Rechargez la page.</Notice>
        )}
      </Section>

      <div className="space-y-6">
        <Section title="Confort de l'admin" contentClassName="space-y-1">
          {COMFORT.map(({ key, label, description }, i) => (
            <div key={key}>
              {i > 0 && <Separator className="my-1" />}
              <SwitchRow
                label={label}
                description={computed.ase[key] ? `${description} Géré par Admin and Site Enhancements pour l'instant.` : description}
                checked={!!values[key]}
                onChange={v => setValue(key, v)}
              />
            </div>
          ))}
        </Section>

        {entries.some(e => e.hidden) && (
          <Section title="Qui voit les menus cachés ?" description="Les comptes de l'agence. Les pages restent ouvertes à qui en connaît l'adresse : cacher un menu range l'admin, sans retirer de droit.">
            <div className="space-y-3">
              {computed.administrators.map(a => (
                <div key={a.id} className="flex items-start gap-2">
                  <Checkbox
                    id={`wr-agency-${a.id}`}
                    className="mt-0.5"
                    checked={a.auto || agency.includes(a.id)}
                    disabled={a.auto}
                    onCheckedChange={c => setValue('agency_users', c === true ? [...agency, a.id] : agency.filter(id => id !== a.id))}
                  />
                  <Label htmlFor={`wr-agency-${a.id}`} className="block min-w-0 font-normal">
                    <span className="block font-medium">{a.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{a.email}{a.auto && ' · adresse Werocket'}</span>
                  </Label>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </form>
  )
}

function MenuList({ entries, original, onChange, latest }: {
  entries: MenuEntry[]
  original: OriginalMenu[]
  onChange: (entries: MenuEntry[]) => void
  latest: () => MenuEntry[]
}) {
  const drag = useRef<number | null>(null)
  const [target, setTarget] = useState<{ index: number; after: boolean } | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const sources = useMemo(() => new Map(original.filter(o => o.type === 'item').map(o => [o.slug, o])), [original])

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= entries.length) return
    const next = [...entries]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onChange(next)
  }

  /** Flèches : saute les menus d'extensions absentes, qui ne sont pas affichés. */
  function step(from: number, direction: -1 | 1) {
    let to = from + direction
    while (entries[to]?.type === 'item' && !sources.has(entries[to].slug)) to += direction
    move(from, to)
  }

  const patch = (slug: string, change: Partial<MenuEntry>) =>
    onChange(latest().map(e => (e.type === 'item' && e.slug === slug ? { ...e, ...change } : e)))

  function drop() {
    const from = drag.current
    if (from !== null && target) {
      let to = target.index + (target.after ? 1 : 0)
      if (from < to) to -= 1
      move(from, to)
    }
    drag.current = null
    setTarget(null)
  }

  return (
    <>
      <ul className="space-y-1">
        {entries.map((entry, index) => {
          const source = sources.get(entry.slug)
          // Extension désactivée : son réglage est gardé pour son retour, sans l'afficher.
          if (entry.type === 'item' && !source) return null
          const name = entry.type === 'separator' ? 'Séparateur' : entry.title || source!.name
          const isTarget = target?.index === index && drag.current !== null && drag.current !== index
          return (
            <li
              key={entry.type === 'separator' ? `separator-${index}` : entry.slug}
              draggable={editing !== entry.slug || entry.type === 'separator'}
              onDragStart={e => { drag.current = index; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name) }}
              onDragEnd={() => { drag.current = null; setTarget(null) }}
              onDragOver={e => {
                if (drag.current === null) return
                e.preventDefault()
                const box = e.currentTarget.getBoundingClientRect()
                const after = e.clientY > box.top + box.height / 2
                if (target?.index !== index || target.after !== after) setTarget({ index, after })
              }}
              onDrop={e => { e.preventDefault(); drop() }}
              className={cn(
                'group m-0 flex cursor-grab items-center gap-3 px-3 active:cursor-grabbing',
                entry.type === 'item' ? 'min-h-10 rounded-2xl border border-border bg-card' : 'min-h-7',
                entry.hidden && 'bg-muted',
                isTarget && (target!.after ? 'shadow-[0_2px_0_0_var(--primary)]' : 'shadow-[0_-2px_0_0_var(--primary)]'),
              )}
            >
              <IconGripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {entry.type === 'separator' ? (
                <>
                  <Separator className="flex-1" />
                  <span className="text-xs text-muted-foreground">Séparateur</span>
                </>
              ) : (
                <>
                  <MenuIcon icon={source!.icon} />
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {editing === entry.slug ? (
                      <Input
                        autoFocus
                        defaultValue={name}
                        maxLength={60}
                        aria-label={`Nouveau nom de « ${source!.name} »`}
                        className="h-8 max-w-64"
                        onFocus={e => e.currentTarget.select()}
                        onKeyDown={e => {
                          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
                          if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur() }
                        }}
                        onBlur={e => {
                          const title = e.currentTarget.value.trim()
                          patch(entry.slug, { title: title === source!.name ? '' : title })
                          setEditing(null)
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing(entry.slug)}
                        title="Renommer"
                        className={cn('cursor-text truncate rounded-md text-sm font-medium hover:underline', entry.hidden ? 'text-muted-foreground' : 'text-foreground')}
                      >
                        {name}
                      </button>
                    )}
                    {entry.title && entry.title !== source!.name && <span className="truncate text-xs text-muted-foreground">{source!.name}</span>}
                  </div>
                </>
              )}
              <div className="flex shrink-0 items-center gap-1">
                <span className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <Button type="button" variant="ghost" size="icon-sm" disabled={index === 0} onClick={() => step(index, -1)} aria-label={`Monter « ${name} »`}>
                    <IconArrowUp className="size-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={index === entries.length - 1} onClick={() => step(index, 1)} aria-label={`Descendre « ${name} »`}>
                    <IconArrowDown className="size-4" />
                  </Button>
                </span>
                {entry.type === 'separator' ? (
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(entries.filter((_, i) => i !== index))} aria-label="Retirer ce séparateur">
                    <IconX className="size-4" />
                  </Button>
                ) : entry.slug === OWN_SLUG ? (
                  <span className="flex items-center gap-2 pr-2 text-xs text-muted-foreground">Toujours visible <IconLock className="size-4" aria-hidden /></span>
                ) : (
                  <>
                    {entry.hidden && <span className="text-xs text-muted-foreground">Caché au client</span>}
                    <Button
                      type="button" variant="ghost" size="icon-sm" aria-pressed={entry.hidden}
                      onClick={() => patch(entry.slug, { hidden: !entry.hidden })}
                      aria-label={`Cacher « ${name} » au client`}
                    >
                      {entry.hidden ? <IconEyeOff className="size-4" /> : <IconEye className="size-4" />}
                    </Button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...entries, { type: 'separator', slug: '', title: '', hidden: false }])}>
          <IconPlus className="size-3.5" />
          Ajouter un séparateur
        </Button>
        <p className="text-xs text-muted-foreground">Une extension installée plus tard s'ajoute à la fin.</p>
      </div>
    </>
  )
}
