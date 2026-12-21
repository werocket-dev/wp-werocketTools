import { useEffect, useState } from 'react'
import { useForm, type UseFormRegister } from 'react-hook-form'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  IconEye, IconEyeOff, IconExternalLink, IconRefresh,
  IconCircleCheck, IconAlertTriangle, IconClock, IconClipboard, IconCheck,
  IconLayoutGrid, IconPlugConnected, IconStar,
} from '@tabler/icons-react'
import { api } from '@/lib/api'
import { Spinner } from '../components/Spinner'
import { cn } from '@/lib/utils'
import { copyToClipboard } from '@/lib/clipboard'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import { ReviewsPreview } from '../components/ReviewsPreview'
import { LayoutBuilder } from '../components/layout-builder/LayoutBuilder'
import { CustomizationPanel } from '../components/reviews/CustomizationPanel'
import { BadgePanel } from '../components/reviews/BadgePanel'

const FORM_ID = 'wr-form-reviews'
import { TEMPLATE_META } from '@/frontend/reviews/templates'
import type { ReviewsSettings as TReviewsSettings, ReviewTemplate } from '@/lib/types'
import { Field, Section, SwitchRow } from '../components/form'

const PLACE_ID_FINDER_URL = 'https://developers.google.com/maps/documentation/places/web-service/place-id'

/** Mêmes bornes que GoogleReviewsModule::sanitize_settings(). */
const MAX_REVIEWS = 20
const REFRESH_OPTIONS = [
  { value: 3600, label: 'Toutes les heures' },
  { value: 21600, label: 'Toutes les 6 heures' },
  { value: 86400, label: 'Une fois par jour' },
]

/** Valeur affichée : l'option égale ou juste au-dessus (comme le serveur à l'enregistrement). */
function refreshOption(seconds: number | undefined): number {
  const v = Number(seconds) || 0
  if (v <= 0) return REFRESH_OPTIONS[0].value
  return (REFRESH_OPTIONS.find(o => v <= o.value) ?? REFRESH_OPTIONS[REFRESH_OPTIONS.length - 1]).value
}

type TabId = 'connection' | 'display' | 'badge'
const TABS: TabId[] = ['connection', 'display', 'badge']

function initialTab(): TabId {
  const section = new URLSearchParams(window.location.search).get('section') as TabId | null
  return section && TABS.includes(section) ? section : 'connection'
}

interface SyncResult {
  success: boolean
  count: number
  timestamp: number
  error: string | null
}

interface SyncStatus {
  last_sync: SyncResult | null
  next_sync_ts: number | null
}

function formatRelative(unixTs: number): string {
  const now = Math.floor(Date.now() / 1000)
  const diff = now - unixTs
  if (diff < 60) return 'à l\'instant'
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`
  if (diff < 86400 * 30) return `il y a ${Math.floor(diff / 86400)} j`
  return new Date(unixTs * 1000).toLocaleDateString('fr-FR')
}

function formatAbsolute(unixTs: number): string {
  return new Date(unixTs * 1000).toLocaleString('fr-FR', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export function ReviewsSettings() {
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ last_sync: null, next_sync_ts: null })
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0)
  const [tab, setTab] = useState<TabId>(initialTab)
  const { register, handleSubmit, setValue, watch, reset, getValues } = useForm<TReviewsSettings>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  useEffect(() => {
    api.get<{ settings: TReviewsSettings }>('/settings/google_reviews')
      .then(data => { reset(data.settings); markClean() })
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))

    api.get<SyncStatus>('/reviews/sync-status')
      .then(setSyncStatus)
      .catch(() => {/* silent */})
  }, [reset, markClean])

  async function onSubmit(data: TReviewsSettings) {
    await runSave(async () => {
      const res = await api.put<{ settings: TReviewsSettings }>('/settings/google_reviews', { settings: data })
      reset(res.settings)
      markClean()
    }, 'Réglages des avis Google enregistrés')
  }

  async function handleSync() {
    setSyncing(true)
    try {
      // Sauvegarde d'abord les réglages courants : sinon force_refresh()
      // lit l'ancien Place ID / clé API et échoue avec « champ manquant »
      // alors que le formulaire est rempli.
      const saved = await api.put<{ settings: TReviewsSettings }>('/settings/google_reviews', { settings: getValues() })
      reset(saved.settings)
      markClean()

      const result = await api.post<SyncStatus>('/reviews/refresh', {})
      setSyncStatus(result)
      if (result.last_sync?.success) {
        toast.success('Réglages enregistrés et avis synchronisés', { description: `${result.last_sync.count} avis récupérés` })
        setPreviewRefreshKey(k => k + 1)
      } else {
        toast.error(result.last_sync?.error || 'Échec de la synchronisation')
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur lors de la synchronisation')
    } finally {
      setSyncing(false)
    }
  }

  if (loading) return <Spinner />

  const currentTemplate = (watch('template') as ReviewTemplate) || 'classic'

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <Tabs value={tab} onValueChange={v => setTab(v as TabId)}>
        <TabsList className="flex h-auto w-fit flex-wrap rounded-3xl">
          <TabsTrigger value="connection"><IconPlugConnected />Connexion</TabsTrigger>
          <TabsTrigger value="display"><IconLayoutGrid />Affichage</TabsTrigger>
          <TabsTrigger value="badge"><IconStar />Badge</TabsTrigger>
        </TabsList>

        {/* ─── Connexion : la fiche Google et la synchronisation ─── */}
        <TabsContent value="connection" className="space-y-4">
          <Section title="Fiche Google" description="La fiche Google Business Profile dont les avis sont affichés.">
            <Field label="Identifiant de la fiche" hint="Commence par ChIJ. Le bouton ouvre l'outil de Google pour le trouver.">
              <div className="flex items-center gap-2">
                <Input {...register('google_place_id')} placeholder="ChIJ..." className="flex-1" />
                <Button type="button" variant="outline" asChild className="shrink-0 whitespace-nowrap">
                  <a href={PLACE_ID_FINDER_URL} target="_blank" rel="noreferrer noopener">
                    <IconExternalLink />
                    Trouver l'identifiant
                  </a>
                </Button>
              </div>
            </Field>
            <Field label="Clé Google" hint="Fournie par l'agence ; elle reste masquée. Laissez vide pour utiliser la clé de l'agence.">
              <SecretInput registration={register('google_api_key')} placeholder="AIza..." />
            </Field>
            <Field label="Mise à jour des avis" hint="Plus souvent = plus d'appels facturés par Google. Une synchronisation complète a aussi lieu chaque semaine.">
              <Select
                value={String(refreshOption(watch('cache_duration')))}
                onValueChange={v => setValue('cache_duration', Number(v))}
              >
                <SelectTrigger className="w-full sm:w-72"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REFRESH_OPTIONS.map(o => (
                    <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </Section>

          <Section
            title="Synchronisation"
            description="Récupère tout de suite les derniers avis de la fiche."
            action={
              <Button type="button" variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
                <IconRefresh className={syncing ? 'animate-spin' : ''} />
                {syncing ? 'Synchronisation…' : 'Enregistrer et synchroniser'}
              </Button>
            }
          >
            <SyncStatusLine status={syncStatus} />
          </Section>
        </TabsContent>

        {/* ─── Affichage : aperçu en tête, puis contenu, modèle, disposition, couleurs ─── */}
        <TabsContent value="display" className="space-y-4">
          <Section
            title="Aperçu"
            description="Suit vos réglages en direct, avant même d'enregistrer."
            action={<ShortcodeClipboard code="[werocket_reviews]" />}
          >
            <div className="rounded-2xl bg-muted/40 p-4 sm:p-6">
              <ReviewsPreview watch={watch} refreshKey={previewRefreshKey} />
            </div>
          </Section>

          <Section title="Contenu" description="Quels avis afficher, et avec quelles informations.">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="Nombre d'avis"
                hint={`De 1 à ${MAX_REVIEWS}. Google n'en donne que quelques-uns à chaque synchronisation : la liste s'enrichit avec le temps.`}
              >
                <Input {...register('reviews_count', { valueAsNumber: true })} type="number" min={1} max={MAX_REVIEWS} />
              </Field>
              <Field label="Note minimale">
                <Select onValueChange={v => setValue('min_rating', parseInt(v))} value={String(watch('min_rating') ?? 4)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map(n => (
                      <SelectItem key={n} value={String(n)}>{n} étoile{n > 1 ? 's' : ''} minimum</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="space-y-3">
              <SwitchRow label="Afficher les étoiles" checked={watch('show_rating')} onChange={v => setValue('show_rating', v)} />
              <SwitchRow label="Afficher la date" checked={watch('show_date')} onChange={v => setValue('show_date', v)} />
              <SwitchRow label="Afficher les photos des auteurs" checked={watch('show_avatar')} onChange={v => setValue('show_avatar', v)} />
            </div>
          </Section>

          <Section title="Modèle" description="L'allure de chaque avis.">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {(Object.entries(TEMPLATE_META) as [ReviewTemplate, typeof TEMPLATE_META[ReviewTemplate]][]).map(([key, meta]) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setValue('template', key)}
                  aria-pressed={currentTemplate === key}
                  className={cn(
                    'flex flex-col items-stretch gap-2 rounded-2xl border-2 p-2.5 text-left transition-all',
                    currentTemplate === key
                      ? 'border-primary bg-primary/5 shadow-sm'
                      : 'border-border bg-card hover:border-foreground/30'
                  )}
                >
                  <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-muted/60 p-2">
                    {meta.thumbnail}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-foreground">{meta.label}</div>
                    <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">{meta.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </Section>

          <Section title="Disposition" description="Grille, liste ou carrousel, et l'espacement des cartes.">
            <LayoutBuilder watch={watch} setValue={setValue} register={register} />
          </Section>

          <Section title="Couleurs et détails">
            <CustomizationPanel watch={watch} setValue={setValue} />
          </Section>
        </TabsContent>

        {/* ─── Badge : note Google compacte ─── */}
        <TabsContent value="badge">
          <Section
            title="Badge note Google"
            description="Logo Google, note, étoiles et nombre d'avis : idéal dans un en-tête ou un pied de page."
            action={<ShortcodeClipboard code="[werocket_reviews_badge]" />}
          >
            <BadgePanel watch={watch} setValue={setValue} refreshKey={previewRefreshKey} />
          </Section>
        </TabsContent>
      </Tabs>
    </form>
  )
}

/**
 * Input masqué par défaut (type password) avec bouton œil pour révéler
 * temporairement la valeur — pour les secrets type clé API.
 */
function SecretInput({
  registration,
  placeholder,
}: {
  registration: ReturnType<UseFormRegister<TReviewsSettings>>
  placeholder?: string
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Input
        {...registration}
        type={visible ? 'text' : 'password'}
        autoComplete="off"
        placeholder={placeholder}
        className="pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible(v => !v)}
        aria-label={visible ? 'Masquer la clé' : 'Afficher la clé'}
        title={visible ? 'Masquer la clé' : 'Afficher la clé'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
      >
        {visible ? <IconEyeOff size={16} /> : <IconEye size={16} />}
      </button>
    </div>
  )
}



function SyncStatusLine({ status }: { status: SyncStatus }) {
  const last = status.last_sync
  const next = status.next_sync_ts

  return (
    <div className="space-y-1.5 text-sm">
      {!last ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <IconClock size={16} />
          Jamais synchronisé
        </p>
      ) : last.success ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <IconCircleCheck size={16} className="text-primary" />
          <span className="font-medium">Dernière synchronisation</span>
          <span className="text-muted-foreground" title={formatAbsolute(last.timestamp)}>
            {formatRelative(last.timestamp)} · {last.count} avis enregistrés
          </span>
        </p>
      ) : (
        <p className="flex items-start gap-2">
          <IconAlertTriangle size={16} className="mt-0.5 shrink-0 text-destructive" />
          <span>
            <span className="font-medium">La dernière synchronisation a échoué :</span>{' '}
            <span className="break-words text-muted-foreground">{last.error}</span>
          </span>
        </p>
      )}
      {next && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <IconClock size={14} />
          Prochaine synchronisation automatique : {formatAbsolute(next)}
        </p>
      )}
    </div>
  )
}

function ShortcodeClipboard({ code }: { code: string }) {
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
