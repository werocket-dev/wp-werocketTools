import { useEffect, useState } from 'react'
import { useForm, useFieldArray, type Control, type UseFormRegister, type UseFormSetValue, type UseFormWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  IconMapPin, IconClock, IconPlus, IconTrash, IconX, IconCopy, IconReceipt,
  IconBuildingStore, IconCalendarTime, IconAlertCircle, IconPalette,
  IconExternalLink, IconCircleCheck, IconAlertTriangle,
} from '@tabler/icons-react'
import { api, adminUrl } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Spinner } from '../components/Spinner'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import type {
  ClickCollectSettings as TClickCollectSettings, ClickCollectLocation,
  DayKey, CCDaySchedule, CCTimeSlot,
} from '@/lib/types'
import { ColorField, Field, Section, SwitchRow } from '../components/form'

const FORM_ID = 'wr-form-click-collect'

type TabId = 'locations' | 'slots' | 'order' | 'appearance'
const TABS: TabId[] = ['locations', 'slots', 'order', 'appearance']

function initialTab(): TabId {
  const section = new URLSearchParams(window.location.search).get('section') as TabId | null
  return section && TABS.includes(section) ? section : 'locations'
}

const DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Lundi' },
  { key: 'tue', label: 'Mardi' },
  { key: 'wed', label: 'Mercredi' },
  { key: 'thu', label: 'Jeudi' },
  { key: 'fri', label: 'Vendredi' },
  { key: 'sat', label: 'Samedi' },
  { key: 'sun', label: 'Dimanche' },
]

function emptyDay(): CCDaySchedule {
  return { enabled: false, slots: [] }
}

function emptySchedule(): Record<DayKey, CCDaySchedule> {
  return {
    mon: emptyDay(), tue: emptyDay(), wed: emptyDay(), thu: emptyDay(),
    fri: emptyDay(), sat: emptyDay(), sun: emptyDay(),
  }
}

function newLocation(): ClickCollectLocation {
  return {
    id: 'loc_' + Math.random().toString(36).slice(2, 10),
    name: 'Nouveau lieu de retrait',
    address: '',
    phone: '',
    email: '',
    enabled: true,
    cost: 0,
    schedule: emptySchedule(),
    closed_dates: [],
  }
}

export function ClickCollectSettings() {
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabId>(initialTab)
  /** Index du lieu dont la suppression attend confirmation. */
  const [pendingRemoval, setPendingRemoval] = useState<number | null>(null)
  const { register, handleSubmit, control, setValue, watch, reset } =
    useForm<TClickCollectSettings>({ defaultValues: undefined })
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const { fields: locationFields, append: appendLocation, remove: removeLocation } = useFieldArray({
    control, name: 'locations', keyName: '_key',
  })

  useEffect(() => {
    api.get<{ settings: TClickCollectSettings }>('/settings/click_collect')
      .then(data => { reset(data.settings); markClean() })
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
  }, [reset, markClean])

  async function onSubmit(data: TClickCollectSettings) {
    await runSave(async () => {
      const res = await api.put<{ settings: TClickCollectSettings }>('/settings/click_collect', { settings: data })
      reset(res.settings)
      markClean()
    }, 'Réglages Clic & Collect enregistrés')
  }

  if (loading) return <Spinner />

  const pendingName = pendingRemoval !== null ? watch(`locations.${pendingRemoval}.name`) : ''
  const zones = watch('shipping_zones') ?? []

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">

      {/* ─── Activation en premier : sans zone d'expédition, rien n'apparaît au client ─── */}
      <Section
        title="Activation"
        description="Le retrait en magasin est proposé au client dans les zones d'expédition WooCommerce où la méthode « Clic & Collect » est ajoutée."
        action={
          <Button type="button" variant="outline" size="sm" asChild>
            <a href={adminUrl('admin.php?page=wc-settings&tab=shipping')} target="_blank" rel="noreferrer">
              <IconExternalLink />
              Zones d'expédition
            </a>
          </Button>
        }
      >
        {zones.length > 0 ? (
          <p className="flex items-start gap-2 text-sm">
            <IconCircleCheck size={18} className="mt-0.5 shrink-0 text-primary" />
            <span>
              Proposé aux clients dans {zones.length > 1 ? 'les zones' : 'la zone'}{' '}
              <span className="font-medium">{zones.join(', ')}</span>.
            </span>
          </p>
        ) : (
          <p className="flex items-start gap-2 text-sm">
            <IconAlertTriangle size={18} className="mt-0.5 shrink-0 text-destructive" />
            <span>
              <span className="font-medium">Pas encore proposé aux clients.</span>{' '}
              <span className="text-muted-foreground">
                Dans WooCommerce → Réglages → Expédition, ouvrez une zone et ajoutez la méthode « Clic & Collect ».
              </span>
            </span>
          </p>
        )}
      </Section>

      <Tabs value={tab} onValueChange={v => setTab(v as TabId)}>
        <TabsList className="flex h-auto w-fit flex-wrap rounded-3xl">
          <TabsTrigger value="locations"><IconBuildingStore />Lieux de retrait</TabsTrigger>
          <TabsTrigger value="slots"><IconCalendarTime />Créneaux</TabsTrigger>
          <TabsTrigger value="order"><IconReceipt />Commande et emails</TabsTrigger>
          <TabsTrigger value="appearance"><IconPalette />Apparence</TabsTrigger>
        </TabsList>

        {/* ─── Lieux de retrait ─── */}
        <TabsContent value="locations">
          <Section
            title="Lieux de retrait"
            description="Un ou plusieurs lieux, chacun avec ses horaires d'ouverture."
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => appendLocation(newLocation())}>
                <IconPlus /> Ajouter un lieu
              </Button>
            }
          >
            {locationFields.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                <IconAlertCircle size={28} className="mx-auto mb-2 opacity-60" />
                Aucun lieu pour l'instant. Cliquez sur « Ajouter un lieu » pour commencer.
              </div>
            ) : (
              <Accordion
                type="multiple"
                defaultValue={locationFields.length === 1 ? [locationFields[0]._key] : []}
                className="space-y-3"
              >
                {locationFields.map((field, idx) => (
                  <LocationItem
                    key={field._key}
                    itemKey={field._key}
                    index={idx}
                    control={control}
                    register={register}
                    watch={watch}
                    setValue={setValue}
                    onRemove={() => setPendingRemoval(idx)}
                  />
                ))}
              </Accordion>
            )}
          </Section>
        </TabsContent>

        {/* ─── Créneaux : délai de préparation et fenêtre de réservation ─── */}
        <TabsContent value="slots">
          <Section title="Créneaux de retrait" description="Quand le client peut venir chercher sa commande.">
            <SwitchRow
              label="Imposer un délai de préparation"
              description="Masque les créneaux trop proches de l'heure de la commande."
              checked={!!watch('enable_lead_time')}
              onChange={v => setValue('enable_lead_time', v)}
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field label="Délai de préparation (heures)" hint="Ex. 24 : retrait possible 24 h après la commande.">
                <Input
                  type="number" min={0} step={1}
                  disabled={!watch('enable_lead_time')}
                  {...register('min_lead_time_hours', { valueAsNumber: true })}
                />
              </Field>
              <Field label="Réservation jusqu'à (jours)" hint="Combien de jours à l'avance le client peut choisir.">
                <Input type="number" min={1} step={1} {...register('max_days_ahead', { valueAsNumber: true })} />
              </Field>
              <Field label="Durée d'un créneau (minutes)" hint="Ex. 30 : 9:00, 9:30, 10:00…">
                <Input type="number" min={5} step={5} {...register('slot_interval_minutes', { valueAsNumber: true })} />
              </Field>
            </div>
            <Separator />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <SwitchRow
                label="Demander une heure de retrait"
                description="Désactivé : le client choisit seulement le jour."
                checked={!!watch('require_time_slot')}
                onChange={v => setValue('require_time_slot', v)}
              />
              <SwitchRow
                label="Refuser les commandes hors créneau"
                description="Bloque la commande si le créneau choisi n'est plus possible (délai ou horaires)."
                checked={!!watch('block_unavailable')}
                onChange={v => setValue('block_unavailable', v)}
              />
            </div>
          </Section>
        </TabsContent>

        {/* ─── Commande et emails : la méthode telle que le client la voit ─── */}
        <TabsContent value="order">
          <Section title="Commande et emails" description="Comment le retrait en magasin apparaît dans le panier, la commande et les emails.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Nom affiché au client">
                <Input {...register('method_title')} placeholder="Clic & Collect" />
              </Field>
              <Field label="Prix (€)" hint="0 = gratuit.">
                <Input type="number" step="0.01" {...register('cost', { valueAsNumber: true })} />
              </Field>
            </div>
            <Field label="Description courte">
              <Textarea rows={2} {...register('method_description')} />
            </Field>
            <Field label="Instructions (commande et emails)" hint="Ex. « Présentez votre numéro de commande au comptoir. »">
              <Textarea rows={3} {...register('instructions')} />
            </Field>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <SwitchRow
                label="Dans le panier"
                description="Lieu et date sous le mode de livraison."
                checked={!!watch('show_in_cart')}
                onChange={v => setValue('show_in_cart', v)}
              />
              <SwitchRow
                label="Dans la commande"
                description="Page de confirmation et espace client."
                checked={!!watch('show_in_order')}
                onChange={v => setValue('show_in_order', v)}
              />
              <SwitchRow
                label="Dans les emails"
                description="Emails de commande envoyés au client."
                checked={!!watch('show_in_emails')}
                onChange={v => setValue('show_in_emails', v)}
              />
            </div>
          </Section>
        </TabsContent>

        {/* ─── Apparence du choix du créneau au paiement ─── */}
        <TabsContent value="appearance">
          <Section title="Apparence du calendrier" description="Les couleurs du choix du jour et de l'heure, au moment de la commande.">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ColorField
                  label="Couleur principale"
                  description="Jour choisi, créneau choisi."
                  value={watch('accent_color') ?? '#0F766E'}
                  onChange={v => setValue('accent_color', v)}
                />
                <ColorField
                  label="Texte sur la couleur principale"
                  description="Chiffre du jour choisi."
                  value={watch('accent_text_color') ?? '#FFFFFF'}
                  onChange={v => setValue('accent_text_color', v)}
                />
                <ColorField
                  label="Fond du bloc"
                  description="Arrière-plan de « Retrait en magasin »."
                  value={watch('panel_bg_color') ?? '#FAF8F4'}
                  onChange={v => setValue('panel_bg_color', v)}
                />
                <ColorField
                  label="Bordures"
                  description="Contour du bloc et du calendrier."
                  value={watch('panel_border_color') ?? '#E7E1D5'}
                  onChange={v => setValue('panel_border_color', v)}
                />
                <ColorField
                  label="Texte"
                  description="Texte principal."
                  value={watch('text_color') ?? '#1F2A37'}
                  onChange={v => setValue('text_color', v)}
                />
              </div>
              <CalendarPreview
                accent={watch('accent_color') ?? '#0F766E'}
                accentText={watch('accent_text_color') ?? '#FFFFFF'}
                panelBg={watch('panel_bg_color') ?? '#FAF8F4'}
                panelBorder={watch('panel_border_color') ?? '#E7E1D5'}
                text={watch('text_color') ?? '#1F2A37'}
              />
            </div>
          </Section>
        </TabsContent>
      </Tabs>

      <Dialog open={pendingRemoval !== null} onOpenChange={open => { if (!open) setPendingRemoval(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Supprimer « {pendingName || 'ce lieu'} » ?</DialogTitle>
            <DialogDescription>
              Le lieu et ses horaires disparaîtront à l'enregistrement. Les commandes déjà passées ne sont pas touchées.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingRemoval(null)}>Annuler</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (pendingRemoval !== null) removeLocation(pendingRemoval)
                setPendingRemoval(null)
              }}
            >
              Supprimer le lieu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  )
}

function LocationItem({
  itemKey, index, control, register, watch, setValue, onRemove,
}: {
  itemKey: string
  index: number
  control: Control<TClickCollectSettings>
  register: UseFormRegister<TClickCollectSettings>
  watch: UseFormWatch<TClickCollectSettings>
  setValue: UseFormSetValue<TClickCollectSettings>
  onRemove: () => void
}) {
  const name = watch(`locations.${index}.name`)
  const enabled = !!watch(`locations.${index}.enabled`)
  const schedule = watch(`locations.${index}.schedule`)
  const openDays = DAYS.filter(d => schedule?.[d.key]?.enabled && (schedule[d.key].slots?.length ?? 0) > 0).length

  /** Recopie les horaires d'un jour sur les six autres (ouvert ou fermé compris). */
  function copyToAllDays(from: DayKey) {
    const source = schedule?.[from]
    if (!source) return
    for (const d of DAYS) {
      if (d.key === from) continue
      setValue(`locations.${index}.schedule.${d.key}.enabled`, !!source.enabled, { shouldDirty: true })
      setValue(
        `locations.${index}.schedule.${d.key}.slots`,
        (source.slots ?? []).map(s => ({ start: s.start, end: s.end })),
        { shouldDirty: true },
      )
    }
    toast.success(`Horaires du ${DAYS.find(d => d.key === from)?.label.toLowerCase()} copiés sur tous les jours`)
  }

  return (
    <AccordionItem value={itemKey} className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 py-1 pr-3 pl-4">
        <AccordionTrigger className="flex-1 py-3 hover:no-underline">
          <div className="flex min-w-0 items-center gap-3">
            <IconMapPin size={16} className="shrink-0 text-primary" />
            <span className="truncate font-semibold">{name || 'Lieu sans nom'}</span>
            <span className="shrink-0 text-xs font-normal text-muted-foreground">
              {openDays === 0 ? 'aucun jour ouvert' : `${openDays} jour${openDays > 1 ? 's' : ''} ouvert${openDays > 1 ? 's' : ''}`}
            </span>
            {!enabled && <Badge variant="secondary">Désactivé</Badge>}
          </div>
        </AccordionTrigger>
        <div className="flex shrink-0 items-center gap-1">
          <Switch
            checked={enabled}
            onCheckedChange={v => setValue(`locations.${index}.enabled`, v)}
            aria-label="Proposer ce lieu aux clients"
          />
          <Button
            type="button" variant="ghost" size="icon"
            className="text-muted-foreground hover:text-destructive"
            onClick={onRemove}
            aria-label="Supprimer ce lieu"
            title="Supprimer ce lieu"
          >
            <IconTrash />
          </Button>
        </div>
      </div>

      <AccordionContent className="space-y-4 px-4 pb-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Nom du lieu">
            <Input {...register(`locations.${index}.name`)} placeholder="Boutique Paris" />
          </Field>
          <Field label="Supplément pour ce lieu (€)" hint="S'ajoute au prix du retrait. 0 = aucun.">
            <Input type="number" step="0.01" {...register(`locations.${index}.cost`, { valueAsNumber: true })} />
          </Field>
        </div>
        <Field label="Adresse">
          <Textarea rows={2} {...register(`locations.${index}.address`)} placeholder={'12 rue de Paris\n75001 Paris'} />
        </Field>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Téléphone">
            <Input {...register(`locations.${index}.phone`)} placeholder="01 23 45 67 89" />
          </Field>
          <Field label="Email de contact">
            <Input type="email" {...register(`locations.${index}.email`)} placeholder="boutique@monsite.fr" />
          </Field>
        </div>

        <Separator />

        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <IconClock size={15} /> Horaires d'ouverture
          </h4>
          <div className="divide-y divide-border rounded-2xl border border-border">
            {DAYS.map(d => (
              <DayScheduleRow
                key={d.key}
                dayKey={d.key}
                label={d.label}
                locationIndex={index}
                control={control}
                register={register}
                watch={watch}
                setValue={setValue}
                onCopyToAll={() => copyToAllDays(d.key)}
              />
            ))}
          </div>
        </div>
      </AccordionContent>
    </AccordionItem>
  )
}

function DayScheduleRow({
  dayKey, label, locationIndex, control, register, watch, setValue, onCopyToAll,
}: {
  dayKey: DayKey
  label: string
  locationIndex: number
  control: Control<TClickCollectSettings>
  register: UseFormRegister<TClickCollectSettings>
  watch: UseFormWatch<TClickCollectSettings>
  setValue: UseFormSetValue<TClickCollectSettings>
  onCopyToAll: () => void
}) {
  const enabled = !!watch(`locations.${locationIndex}.schedule.${dayKey}.enabled`)
  const { fields, append, remove } = useFieldArray({
    control,
    name: `locations.${locationIndex}.schedule.${dayKey}.slots` as const,
    keyName: '_key',
  })
  const open = enabled && fields.length > 0

  function addSlot() {
    const last = fields[fields.length - 1] as unknown as CCTimeSlot | undefined
    const start = last?.end || '09:00'
    append({ start, end: bumpTime(start, 3) } as CCTimeSlot)
    if (!enabled) {
      setValue(`locations.${locationIndex}.schedule.${dayKey}.enabled`, true)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
      <div className="flex w-32 shrink-0 items-center gap-2.5">
        <Switch
          checked={enabled}
          onCheckedChange={v => setValue(`locations.${locationIndex}.schedule.${dayKey}.enabled`, v)}
          aria-label={`Ouvert le ${label.toLowerCase()}`}
        />
        <span className={cn('text-sm font-medium', enabled ? 'text-foreground' : 'text-muted-foreground')}>{label}</span>
      </div>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {!open ? (
          <span className="text-sm text-muted-foreground">Fermé</span>
        ) : fields.map((slot, sIdx) => (
          <div key={slot._key} className="flex items-center gap-1">
            <Input
              type="time"
              aria-label={`${label}, début`}
              {...register(`locations.${locationIndex}.schedule.${dayKey}.slots.${sIdx}.start`)}
              className="h-8 w-28"
            />
            <span className="text-xs text-muted-foreground">à</span>
            <Input
              type="time"
              aria-label={`${label}, fin`}
              {...register(`locations.${locationIndex}.schedule.${dayKey}.slots.${sIdx}.end`)}
              className="h-8 w-28"
            />
            <Button
              type="button" variant="ghost" size="icon"
              className="size-7 text-muted-foreground hover:text-destructive"
              onClick={() => remove(sIdx)}
              aria-label="Retirer cet horaire"
              title="Retirer cet horaire"
            >
              <IconX />
            </Button>
          </div>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={addSlot} className="h-7 text-xs">
          <IconPlus /> Horaire
        </Button>
        <Button
          type="button" variant="ghost" size="icon"
          className="size-7 text-muted-foreground"
          onClick={onCopyToAll}
          aria-label={`Copier les horaires du ${label.toLowerCase()} sur tous les jours`}
          title="Copier sur tous les jours"
        >
          <IconCopy />
        </Button>
      </div>
    </div>
  )
}

function bumpTime(hhmm: string, hours: number): string {
  const [h, m] = hhmm.split(':').map(n => parseInt(n, 10))
  if (Number.isNaN(h) || Number.isNaN(m)) return '18:00'
  const total = (h + hours) * 60 + m
  const hh = Math.min(23, Math.floor(total / 60))
  const mm = total % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}




function CalendarPreview({
  accent, accentText, panelBg, panelBorder, text,
}: {
  accent: string
  accentText: string
  panelBg: string
  panelBorder: string
  text: string
}) {
  const weeks = [
    [null, null, null, null, null, null, 1],
    [2, 3, 4, 5, 6, 7, 8],
    [9, 10, 11, 12, 13, 14, 15],
    [16, 17, 18, 19, 20, 21, 22],
    [23, 24, 25, 26, 27, 28, 29],
    [30, null, null, null, null, null, null],
  ]
  const closed = new Set([7, 14, 21, 28])
  const selected = 13
  const today = 11
  const weekdayLabels = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']

  return (
    <div
      className="rounded-2xl p-4"
      style={{ background: panelBg, border: `1px solid ${panelBorder}`, color: text }}
    >
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          className="size-7 rounded-full inline-flex items-center justify-center text-xs"
          style={{ border: `1px solid ${panelBorder}`, color: text }}
        >‹</button>
        <span className="text-sm font-bold capitalize" style={{ color: text }}>septembre 2026</span>
        <button
          type="button"
          className="size-7 rounded-full inline-flex items-center justify-center text-xs"
          style={{ border: `1px solid ${panelBorder}`, color: text }}
        >›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 mb-1.5">
        {weekdayLabels.map(d => (
          <span key={d} className="text-center text-[9px] font-semibold uppercase tracking-wider"
            style={{ color: hexAlpha(text, 0.55) }}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map((d, i) => {
          if (d === null) return <span key={i} className="aspect-square" />
          const isSelected = d === selected
          const isToday = d === today
          const isClosed = closed.has(d)
          const isPast = d < 5
          const style: React.CSSProperties = {
            color: isSelected ? accentText : (isPast || isClosed) ? hexAlpha(text, 0.3) : text,
            background: isSelected ? accent : 'transparent',
            boxShadow: isToday && !isSelected ? `inset 0 0 0 1.5px ${hexAlpha(accent, 0.4)}` : undefined,
            backgroundImage: isClosed
              ? `repeating-linear-gradient(45deg, transparent 0, transparent 3px, ${hexAlpha(text, 0.15)} 3px, ${hexAlpha(text, 0.15)} 4px)`
              : undefined,
            textDecoration: isClosed || isPast ? 'line-through' : 'none',
            fontWeight: isSelected ? 700 : 500,
          }
          return (
            <span
              key={i}
              className="aspect-square rounded-[8px] inline-flex items-center justify-center text-[11px] tabular-nums"
              style={style}
            >{d}</span>
          )
        })}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {['10:00', '10:30', '11:00'].map((t, i) => {
          const active = i === 1
          return (
            <span
              key={t}
              className="text-center text-[11px] font-semibold rounded-md py-1.5"
              style={{
                background: active ? accent : '#fff',
                color: active ? accentText : text,
                border: `1px solid ${active ? accent : panelBorder}`,
              }}
            >{t}</span>
          )
        })}
      </div>
    </div>
  )
}

function hexAlpha(hex: string, alpha: number): string {
  const v = hex.replace('#', '')
  if (v.length !== 3 && v.length !== 6) return hex
  const full = v.length === 3 ? v.split('').map(c => c + c).join('') : v
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
