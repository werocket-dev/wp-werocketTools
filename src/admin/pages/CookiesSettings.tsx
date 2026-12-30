import { useCallback, useEffect, useState } from 'react'
import { useForm, type UseFormRegister, type UseFormSetValue, type UseFormWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  IconAdjustmentsHorizontal, IconCode, IconCookie, IconLayoutBottombar, IconPlus, IconTrash,
  IconBrandGoogleAnalytics, IconBrandMeta, IconBrandYoutube, IconBrandGoogleMaps,
  IconBrandLinkedin, IconBrandVimeo, IconTag, IconChartHistogram, IconAd,
} from '@tabler/icons-react'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { Spinner } from '../components/Spinner'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import { CookiesPreview } from '../components/CookiesPreview'
import { CookieScannerCard } from '../components/cookies/CookieScannerCard'
import type { CookiesSettings, CookieService, LegalPageLink } from '@/lib/types'
import { ColorField, Field, Section, SwitchRow } from '../components/form'

const FORM_ID = 'wr-form-cookies'

type ServiceWithCsv = CookieService & { _cookies_csv: string }
type FormValues = Omit<CookiesSettings, 'services'>
type PageOption = { id: number; title: string; path: string }

type TabId = 'banner' | 'services' | 'behavior' | 'advanced'

/** Anciens noms d'onglets (liens des alertes, favoris) → nouveaux onglets. */
const SECTION_TO_TAB: Record<string, TabId> = {
  banner: 'banner', texts: 'banner', appearance: 'banner',
  services: 'services',
  behavior: 'behavior', gcm: 'behavior',
  advanced: 'advanced', general: 'advanced',
}

const PURPOSE_KEYS = ['necessary', 'analytics', 'marketing', 'preferences'] as const
const PURPOSE_LABELS: Record<string, string> = {
  necessary: 'Nécessaires',
  analytics: 'Statistiques',
  marketing: 'Marketing',
  preferences: 'Préférences',
}

const POSITIONS: { value: CookiesSettings['position']; label: string }[] = [
  { value: 'bottom-left', label: 'En bas à gauche' },
  { value: 'bottom-right', label: 'En bas à droite' },
  { value: 'top-left', label: 'En haut à gauche' },
  { value: 'top-right', label: 'En haut à droite' },
  { value: 'center', label: 'Barre complète' },
]

const THEMES: { value: CookiesSettings['theme']; label: string; description: string; swatch: string }[] = [
  { value: 'site', label: 'Couleurs du site', description: 'Fond blanc, boutons à la couleur principale de Breakdance', swatch: 'bg-muted ring-1 ring-border' },
  { value: 'light', label: 'Clair', description: 'Fond blanc, boutons verts', swatch: 'bg-card ring-1 ring-border' },
  { value: 'dark', label: 'Sombre', description: 'Fond foncé, texte clair', swatch: 'bg-inverse' },
  { value: 'custom', label: 'Personnalisé', description: 'Vous choisissez chaque couleur', swatch: 'bg-gradient-to-br from-primary to-warning' },
]

const CUSTOM_COLORS: [keyof FormValues, string][] = [
  ['color_primary', 'Couleur principale'],
  ['color_primary_hover', 'Couleur principale (survol)'],
  ['color_background', 'Fond'],
  ['color_text', 'Texte'],
  ['color_text_secondary', 'Texte secondaire'],
  ['color_border', 'Bordure'],
  ['color_toggle_on', 'Interrupteur activé'],
  ['color_toggle_off', 'Interrupteur désactivé'],
]

/*
 * Logos des services connus : couleurs des marques (données, pas du thème
 * de l'interface), seule exception assumée à la règle « tokens uniquement ».
 */
type ServiceMeta = { Icon: typeof IconCookie; color: string; bg: string }
const SERVICE_META: Record<string, ServiceMeta> = {
  'google-analytics':   { Icon: IconBrandGoogleAnalytics, color: '#E37400', bg: 'rgb(255 247 237)' },
  'google-tag-manager': { Icon: IconTag,                  color: '#1A73E8', bg: 'rgb(239 246 255)' },
  'google-ads':         { Icon: IconAd,                   color: '#34A853', bg: 'rgb(236 253 245)' },
  'google-maps':        { Icon: IconBrandGoogleMaps,      color: '#34A853', bg: 'rgb(236 253 245)' },
  'facebook-pixel':     { Icon: IconBrandMeta,            color: '#0866FF', bg: 'rgb(239 246 255)' },
  'hotjar':             { Icon: IconChartHistogram,       color: '#FD3A5C', bg: 'rgb(255 241 242)' },
  'linkedin-insight':   { Icon: IconBrandLinkedin,        color: '#0A66C2', bg: 'rgb(239 246 255)' },
  'youtube':            { Icon: IconBrandYoutube,         color: '#FF0000', bg: 'rgb(254 242 242)' },
  'vimeo':              { Icon: IconBrandVimeo,           color: '#1AB7EA', bg: 'rgb(236 254 255)' },
}

export function CookiesSettings() {
  const [loading, setLoading] = useState(true)
  const [services, setServices] = useState<ServiceWithCsv[]>([])
  const [legal, setLegal] = useState<CookiesSettings['legal_pages']>()
  const [siteColor, setSiteColor] = useState('')
  const [pages, setPages] = useState<PageOption[]>([])
  const [tab, setTab] = useState<TabId>(
    SECTION_TO_TAB[new URLSearchParams(window.location.search).get('section') ?? ''] ?? 'banner'
  )

  const { register, handleSubmit, setValue, watch, reset } = useForm<FormValues>()
  // legal_pages et site_color sont calculés par le serveur : ils ne comptent pas comme une modification.
  const { legal_pages: _computed, site_color: _color, ...formValues } = watch()
  const { dirty, markClean } = useDirtyTracker({ form: formValues, services })
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const applySettings = useCallback((settings: CookiesSettings) => {
    const { services: svc, legal_pages, site_color, ...rest } = settings
    reset(rest as FormValues)
    setLegal(legal_pages)
    setSiteColor(site_color ?? '')
    setServices((svc ?? []).map(s => ({ ...s, _cookies_csv: s.cookies.join(', ') })))
    markClean()
  }, [reset, markClean])

  const loadSettings = useCallback(async () => {
    const data = await api.get<{ settings: CookiesSettings }>('/settings/cookies')
    applySettings(data.settings)
  }, [applySettings])

  useEffect(() => {
    loadSettings()
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
    // Non bloquant : sans la liste, les pages légales restent en « Automatique ».
    api.get<PageOption[]>('/pages').then(setPages).catch(e => console.error('[WeRocketTools] /pages', e))
  }, [loadSettings])

  function updateService(index: number, patch: Partial<ServiceWithCsv>) {
    setServices(prev => prev.map((s, i) => i === index ? { ...s, ...patch } : s))
  }

  function addService() {
    setServices(prev => [...prev, {
      name: `service-${Date.now().toString(36)}`, title: 'Nouveau service', description: '',
      purposes: ['analytics'], cookies: [], _cookies_csv: '',
      required: false, default: false, opt_out: false, only_once: false, enabled: true,
    }])
  }

  async function onSubmit(data: FormValues) {
    await runSave(async () => {
      const servicesForSubmit = services.map(({ _cookies_csv, ...s }) => ({
        ...s,
        cookies: _cookies_csv.split(',').map(c => c.trim()).filter(Boolean),
      }))
      const { legal_pages: _ignored, site_color: _ignoredColor, ...settings } = data
      const res = await api.put<{ settings: CookiesSettings }>('/settings/cookies', {
        settings: { ...settings, services: servicesForSubmit },
      })
      applySettings(res.settings)
    }, 'Réglages des cookies enregistrés')
  }

  if (loading) return <Spinner />

  const theme = watch('theme') || 'light'
  const position = watch('position') || 'bottom-right'
  const legalShown = {
    privacy: !!legal?.privacy.url || Number(watch('privacy_page_id')) > 0,
    imprint: !!legal?.imprint.url || Number(watch('imprint_page_id')) > 0,
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <Tabs value={tab} onValueChange={v => setTab(v as TabId)}>
        <TabsList className="flex h-auto w-fit flex-wrap rounded-3xl">
          <TabsTrigger value="banner"><IconLayoutBottombar />Bandeau</TabsTrigger>
          <TabsTrigger value="services"><IconCookie />Services et contenus tiers</TabsTrigger>
          <TabsTrigger value="behavior"><IconAdjustmentsHorizontal />Comportement</TabsTrigger>
          <TabsTrigger value="advanced"><IconCode />Avancé</TabsTrigger>
        </TabsList>

        {/* ─── Bandeau : textes, pages légales, apparence + aperçu permanent ─── */}
        <TabsContent value="banner">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-4">
              <Section title="Textes du bandeau" description="Ce que lit le visiteur à sa première visite." contentClassName="space-y-4">
                <Field label="Titre">
                  <Input {...register('texts.notice_title')} placeholder="Gestion des cookies" />
                </Field>
                <Field label="Message">
                  <Textarea {...register('texts.notice_description')} rows={3} placeholder="Nous utilisons des cookies…" />
                </Field>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="Bouton accepter"><Input {...register('texts.accept_all')} /></Field>
                  <Field label="Bouton refuser"><Input {...register('texts.decline_all')} /></Field>
                  <Field label="Lien de personnalisation"><Input {...register('texts.settings')} /></Field>
                </div>
                <Accordion type="single" collapsible>
                  <AccordionItem value="more">
                    <AccordionTrigger className="text-sm">Textes de la fenêtre « Personnaliser »</AccordionTrigger>
                    <AccordionContent className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        <Field label="Accepter la sélection"><Input {...register('texts.accept_selected')} /></Field>
                        <Field label="Enregistrer"><Input {...register('texts.save')} /></Field>
                        <Field label="Fermer"><Input {...register('texts.close')} /></Field>
                      </div>
                      {PURPOSE_KEYS.map(key => (
                        <div key={key} className="grid grid-cols-1 gap-3 md:grid-cols-[200px_minmax(0,1fr)]">
                          <Field label={`Catégorie « ${PURPOSE_LABELS[key]} »`}>
                            <Input {...register(`purposes.${key}.title` as keyof FormValues)} placeholder={PURPOSE_LABELS[key]} />
                          </Field>
                          <Field label="Description">
                            <Input {...register(`purposes.${key}.description` as keyof FormValues)} />
                          </Field>
                        </div>
                      ))}
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </Section>

              <Section
                title="Pages légales"
                description="Le bandeau propose ces deux liens au visiteur avant tout choix."
                contentClassName="space-y-4"
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <LegalPageField
                    label="Politique de confidentialité"
                    value={Number(watch('privacy_page_id')) || 0}
                    onChange={id => setValue('privacy_page_id', id)}
                    resolved={legal?.privacy}
                    pages={pages}
                  />
                  <LegalPageField
                    label="Mentions légales"
                    value={Number(watch('imprint_page_id')) || 0}
                    onChange={id => setValue('imprint_page_id', id)}
                    resolved={legal?.imprint}
                    pages={pages}
                  />
                  <Field label="Texte du lien « confidentialité »"><Input {...register('texts.privacy_policy')} /></Field>
                  <Field label="Texte du lien « mentions légales »"><Input {...register('texts.imprint')} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">
                  Le lien suit la page : il reste juste quand le site passe de la préprod au vrai domaine.
                </p>
              </Section>

              <Section title="Apparence" contentClassName="space-y-5">
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Position</Label>
                  <div role="radiogroup" aria-label="Position du bandeau" className="flex flex-wrap gap-2">
                    {POSITIONS.map(p => (
                      <Button
                        key={p.value}
                        type="button"
                        role="radio"
                        aria-checked={position === p.value}
                        variant={position === p.value ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setValue('position', p.value)}
                      >
                        {p.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Couleurs</Label>
                  <div role="radiogroup" aria-label="Couleurs du bandeau" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {THEMES.map(t => (
                      <button
                        key={t.value}
                        type="button"
                        role="radio"
                        aria-checked={theme === t.value}
                        onClick={() => setValue('theme', t.value)}
                        className={cn(
                          'flex items-start gap-3 rounded-2xl p-3 text-left ring-1 transition-colors',
                          theme === t.value ? 'bg-primary-muted ring-2 ring-primary' : 'ring-border hover:bg-muted'
                        )}
                      >
                        <span className={cn('mt-0.5 size-6 shrink-0 rounded-lg', t.swatch)} style={t.value === 'site' && siteColor ? { backgroundColor: siteColor } : undefined} aria-hidden />
                        <span>
                          <span className="block text-sm font-medium text-foreground">{t.label}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{t.description}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {theme === 'site' && !siteColor && (
                  <p className="text-xs text-muted-foreground">
                    Aucune couleur principale trouvée. Renseignez-la dans Breakdance → Réglages globaux → Couleurs ; sans elle, les boutons restent verts.
                  </p>
                )}

                {theme === 'custom' && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {CUSTOM_COLORS.map(([name, label]) => (
                      <ColorField
                        key={name}
                        label={label}
                        value={(watch(name) as string) ?? ''}
                        onChange={v => setValue(name, v as never)}
                      />
                    ))}
                  </div>
                )}
              </Section>
            </div>

            <CookiesPreview watch={watch} legal={legalShown} siteColor={siteColor} />
          </div>
        </TabsContent>

        {/* ─── Services et contenus tiers ─── */}
        <TabsContent value="services" className="space-y-4">
          <Section
            title="Contenus tiers"
            description="Aucune requête vers Google avant le choix du visiteur."
            contentClassName="divide-y divide-border/60 py-0"
          >
            <SwitchRow
              label="Bloquer les cartes Google Maps"
              description="Les cartes intégrées ne se chargent qu'après acceptation du service « Google Maps » ; un encart propose de les afficher."
              checked={!!watch('block_google_maps')}
              onChange={v => setValue('block_google_maps', v)}
            />
            <SwitchRow
              label="Héberger les Google Fonts sur le site"
              description="Les polices Google du thème et de Breakdance sont copiées une fois sur le site puis servies depuis celui-ci : même rendu, sans requête vers Google."
              checked={!!watch('local_google_fonts')}
              onChange={v => setValue('local_google_fonts', v)}
            />
          </Section>

          <CookieScannerCard
            cookieName={watch('cookie_name') || 'werocket_consent'}
            storageMethod={(watch('storage_method') ?? 'cookie') as 'cookie' | 'localStorage'}
            services={services}
            onServicesImported={() => { void loadSettings() }}
          />

          <Section
            title="Services déclarés au visiteur"
            description={`${services.filter(s => s.enabled).length} service(s) actif(s) sur ${services.length}. Cliquez sur un service pour le modifier.`}
            action={
              <Button type="button" variant="outline" size="sm" onClick={addService}>
                <IconPlus className="size-3.5" />
                Ajouter un service
              </Button>
            }
          >
            <Accordion type="multiple">
              {services.map((svc, i) => (
                <ServiceItem
                  key={svc.name}
                  service={svc}
                  onChange={patch => updateService(i, patch)}
                  onRemove={() => setServices(prev => prev.filter((_, j) => j !== i))}
                />
              ))}
            </Accordion>
          </Section>
        </TabsContent>

        {/* ─── Comportement (choix du visiteur, affichage, Consent Mode) ─── */}
        <TabsContent value="behavior" className="space-y-4">
          <Section title="Choix du visiteur" contentClassName="divide-y divide-border/60 py-0">
            <SwitchRow label="Consentement obligatoire" description="Le visiteur doit faire un choix avant de naviguer sur le site." checked={!!watch('must_consent')} onChange={v => setValue('must_consent', v)} />
            <SwitchRow label="Bouton « Tout accepter »" checked={!!watch('accept_all')} onChange={v => setValue('accept_all', v)} />
            <SwitchRow label="Masquer le bouton « Tout refuser »" description="Déconseillé : la CNIL demande que refuser soit aussi simple qu'accepter." checked={!!watch('hide_decline_all')} onChange={v => setValue('hide_decline_all', v)} />
            <SwitchRow label="Masquer le lien « Personnaliser »" checked={!!watch('hide_learn_more')} onChange={v => setValue('hide_learn_more', v)} />
            <SwitchRow label="Masquer l'interrupteur « Tout activer »" description="Dans la fenêtre « Personnaliser »." checked={!!watch('hide_toggle_all')} onChange={v => setValue('hide_toggle_all', v)} />
            <SwitchRow label="Inverser l'ordre des boutons" checked={!!watch('flip_buttons')} onChange={v => setValue('flip_buttons', v)} />
            {/* Ancien réglage global : contraire au RGPD, affiché seulement s'il est encore actif pour pouvoir l'éteindre. */}
            {!!watch('default') && (
              <SwitchRow
                label="Tous les services pré-cochés"
                description="Contraire au RGPD : le visiteur doit cocher lui-même. Désactivez ce réglage."
                checked
                onChange={v => setValue('default', v)}
              />
            )}
          </Section>

          <Section title="Affichage" contentClassName="divide-y divide-border/60 py-0">
            <SwitchRow label="Afficher le bandeau au centre de l'écran" description="Fenêtre centrée sur un fond assombri, au lieu d'un encart." checked={!!watch('notice_as_modal')} onChange={v => setValue('notice_as_modal', v)} />
            <SwitchRow label="Grouper les services par catégorie" description="Dans la fenêtre « Personnaliser »." checked={!!watch('group_by_purpose')} onChange={v => setValue('group_by_purpose', v)} />
          </Section>

          <Section
            title="Google Consent Mode v2"
            description="Indique à Google, avant tout choix du visiteur, ce qui est autorisé. Nécessaire pour Google Ads et Analytics en Europe."
            contentClassName="space-y-4"
          >
            <SwitchRow label="Activer Google Consent Mode v2" checked={!!watch('gcm_enabled')} onChange={v => setValue('gcm_enabled', v)} />
            {!!watch('gcm_enabled') && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {([
                  ['gcm_default_analytics', 'Mesure d\'audience (analytics_storage)'],
                  ['gcm_default_ad_storage', 'Publicité (ad_storage)'],
                  ['gcm_default_ad_user_data', 'Données publicitaires (ad_user_data)'],
                  ['gcm_default_ad_personalization', 'Publicité personnalisée (ad_personalization)'],
                  ['gcm_default_functionality', 'Fonctionnement (functionality_storage)'],
                  ['gcm_default_security', 'Sécurité (security_storage)'],
                ] as [keyof FormValues, string][]).map(([name, label]) => (
                  <Field key={name} label={label}>
                    <Select onValueChange={v => setValue(name, v as never)} value={watch(name) as string}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="denied">Refusé tant que le visiteur n'a pas accepté</SelectItem>
                        <SelectItem value="granted">Autorisé d'office</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                ))}
                <Field label="Délai d'attente du choix (ms)">
                  <Input {...register('gcm_wait_for_update', { valueAsNumber: true })} type="number" min={0} max={2000} />
                </Field>
                <Field label="Pays concernés" hint="Codes séparés par des virgules (FR,BE…). Vide = tous les pays.">
                  <Input {...register('gcm_region')} placeholder="FR,BE,DE" />
                </Field>
              </div>
            )}
          </Section>
        </TabsContent>

        {/* ─── Avancé ─── */}
        <TabsContent value="advanced" className="space-y-4">
          <AdvancedTab register={register} watch={watch} setValue={setValue} />
        </TabsContent>
      </Tabs>
    </form>
  )
}

/** Choix d'une page légale : « Automatique » (page trouvée par le plugin) ou une page précise. */
function LegalPageField({ label, value, onChange, resolved, pages }: {
  label: string
  value: number
  onChange: (id: number) => void
  resolved?: LegalPageLink
  pages: PageOption[]
}) {
  const chosen = pages.find(p => p.id === value)
  let hint: React.ReactNode
  if (value > 0) {
    hint = chosen ? `Page choisie · ${chosen.path}` : 'Page choisie'
  } else if (resolved?.url) {
    const path = (() => { try { return new URL(resolved.url).pathname } catch { return resolved.url } })()
    hint = resolved.auto ? `Trouvée automatiquement · ${path}` : `Ancienne adresse enregistrée · ${path}`
  } else {
    hint = (
      <span className="text-destructive">
        Aucune page trouvée : le lien n'apparaît pas dans le bandeau.{' '}
        <a href="post-new.php?post_type=page" className="underline underline-offset-2">Créer la page</a>
      </span>
    )
  }

  return (
    <Field label={label} hint={hint}>
      <Select value={String(value)} onValueChange={v => onChange(Number(v))}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="0">
            Automatique{value === 0 && resolved?.title ? ` (${resolved.title})` : ''}
          </SelectItem>
          {pages.map(p => (
            <SelectItem key={p.id} value={String(p.id)}>{p.title}</SelectItem>
          ))}
          {value > 0 && !chosen && <SelectItem value={String(value)}>Page n° {value}</SelectItem>}
        </SelectContent>
      </Select>
    </Field>
  )
}

/** Un service déclaré au visiteur : interrupteur, logo, résumé, puis le détail en dépliant. */
function ServiceItem({ service: svc, onChange, onRemove }: {
  service: ServiceWithCsv
  onChange: (patch: Partial<ServiceWithCsv>) => void
  onRemove: () => void
}) {
  const meta = SERVICE_META[svc.name]
  const Icon = meta?.Icon ?? IconCookie
  const cookieCount = svc._cookies_csv.split(',').map(s => s.trim()).filter(Boolean).length
  const purposesLabel = svc.purposes.map(p => PURPOSE_LABELS[p] ?? p).join(' · ')

  function togglePurpose(purpose: string) {
    onChange({
      purposes: svc.purposes.includes(purpose)
        ? svc.purposes.filter(p => p !== purpose)
        : [...svc.purposes, purpose],
    })
  }

  return (
    <AccordionItem value={svc.name}>
      <AccordionTrigger className="-mx-px gap-3 px-4 py-3 hover:no-underline">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div onClick={e => { e.preventDefault(); e.stopPropagation() }} onPointerDown={e => e.stopPropagation()} className="shrink-0">
            <Switch
              checked={svc.enabled}
              onCheckedChange={v => onChange({ enabled: v })}
              aria-label={`${svc.enabled ? 'Désactiver' : 'Activer'} ${svc.title || svc.name}`}
            />
          </div>
          <div
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-2xl transition-opacity',
              !meta && 'bg-primary-muted text-primary',
              !svc.enabled && 'opacity-40 grayscale'
            )}
            style={meta ? { backgroundColor: meta.bg, color: meta.color } : undefined}
          >
            <Icon size={20} />
          </div>
          <div className="min-w-0 flex-1 text-left">
            <div className={cn('truncate text-sm font-medium', !svc.enabled && 'text-muted-foreground')}>{svc.title || svc.name}</div>
            <div className="mt-0.5 truncate text-xs text-muted-foreground">
              {purposesLabel || <span className="italic">Aucune catégorie</span>}
              {cookieCount > 0 && <span className="ml-1.5">· {cookieCount} cookie{cookieCount > 1 ? 's' : ''}</span>}
            </div>
          </div>
          {svc.required && <Badge variant="outline" className="shrink-0 font-normal">Nécessaire</Badge>}
          {!svc.required && svc.default && svc.enabled && <Badge className="shrink-0 bg-warning-muted font-normal text-warning">Pré-coché</Badge>}
        </div>
      </AccordionTrigger>

      <AccordionContent className="space-y-5 pb-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Nom affiché au visiteur">
            <Input value={svc.title} onChange={e => onChange({ title: e.target.value })} />
          </Field>
          <Field label="Cookies" hint="Séparés par des virgules ; * remplace n'importe quelle suite de caractères.">
            <Input value={svc._cookies_csv} onChange={e => onChange({ _cookies_csv: e.target.value })} placeholder="_ga, _gid, …" />
          </Field>
        </div>
        <Field label="Description">
          <Textarea value={svc.description} onChange={e => onChange({ description: e.target.value })} rows={2} />
        </Field>

        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Catégories</Label>
          <div className="flex flex-wrap gap-1.5">
            {PURPOSE_KEYS.map(pk => {
              const active = svc.purposes.includes(pk)
              const disabled = pk === 'necessary' && svc.required
              return (
                <Button
                  key={pk}
                  type="button"
                  size="sm"
                  variant={active ? 'default' : 'outline'}
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => togglePurpose(pk)}
                >
                  {PURPOSE_LABELS[pk]}
                </Button>
              )
            })}
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Options</Label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <OptionCard label="Nécessaire" description="Toujours actif, le visiteur ne peut pas le refuser" checked={svc.required} onChange={v => onChange({ required: v })} />
            <OptionCard label="Pré-coché" description="Contraire au RGPD, sauf pour un service nécessaire" checked={svc.default} onChange={v => onChange({ default: v })} />
            <OptionCard label="Chargé avant le choix" description="Actif tant que le visiteur ne l'a pas refusé (opt-out)" checked={svc.opt_out} onChange={v => onChange({ opt_out: v })} />
            <OptionCard label="Une seule fois" description="Le script du service n'est exécuté qu'une fois" checked={svc.only_once} onChange={v => onChange({ only_once: v })} />
          </div>
        </div>

        {!svc.required && (
          <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={onRemove}>
            <IconTrash className="size-3.5" />
            Retirer ce service
          </Button>
        )}
      </AccordionContent>
    </AccordionItem>
  )
}

function AdvancedTab({ register, watch, setValue }: {
  register: UseFormRegister<FormValues>
  watch: UseFormWatch<FormValues>
  setValue: UseFormSetValue<FormValues>
}) {
  return (
    <>
      <Section title="Enregistrement du choix du visiteur" description="Où et combien de temps le choix est conservé." contentClassName="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Nom du cookie">
          <Input {...register('cookie_name')} placeholder="werocket_consent" />
        </Field>
        <Field label="Durée de conservation (jours)" hint="6 mois (182 jours) : durée recommandée par la CNIL avant de redemander.">
          <Input {...register('cookie_expires_days', { valueAsNumber: true })} type="number" min={1} max={730} />
        </Field>
        <Field label="Domaine (facultatif)" hint="Pour partager le choix entre sous-domaines, par exemple .exemple.fr.">
          <Input {...register('cookie_domain')} placeholder=".exemple.fr" />
        </Field>
        <Field label="Méthode de stockage">
          <Select onValueChange={v => setValue('storage_method', v as 'cookie' | 'localStorage')} value={watch('storage_method')}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="cookie">Cookie</SelectItem>
              <SelectItem value="localStorage">Stockage local du navigateur (localStorage)</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </Section>

      <Section title="Personnalisation technique" contentClassName="space-y-4">
        <SwitchRow label="Autoriser le HTML dans les textes" description="Les balises des descriptions sont interprétées (liens, gras…)." checked={!!watch('html_texts')} onChange={v => setValue('html_texts', v)} />
        <Field label="Classe CSS supplémentaire">
          <Input {...register('additional_class')} placeholder="ma-classe" />
        </Field>
        <Field label="CSS personnalisé">
          <Textarea {...register('custom_css')} rows={6} className="font-mono text-xs" placeholder="/* CSS appliqué au bandeau */" />
        </Field>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="JavaScript après acceptation">
            <Textarea {...register('callback_on_accept')} rows={3} className="font-mono text-xs" placeholder="console.log('accepté')" />
          </Field>
          <Field label="JavaScript après refus">
            <Textarea {...register('callback_on_decline')} rows={3} className="font-mono text-xs" placeholder="console.log('refusé')" />
          </Field>
        </div>
      </Section>

      <Section title="Lien « Gérer mes cookies »" description="À placer dans le pied de page : il rouvre le bandeau pour changer d'avis, ce que la CNIL exige." contentClassName="space-y-3 text-sm text-muted-foreground">
        <code className="block w-fit rounded-xl bg-muted px-2 py-1 text-xs text-foreground">[werocket_manage_cookies]</code>
        <code className="block w-fit rounded-xl bg-muted px-2 py-1 text-xs text-foreground">[werocket_manage_cookies text="Gérer mes cookies" tag="button" class="ma-classe"]</code>
        <p className="text-xs">Options : <code>text</code> (texte du lien), <code>tag</code> (a ou button), <code>class</code>, <code>style</code>.</p>
      </Section>
    </>
  )
}

function OptionCard({ label, description, checked, onChange }: {
  label: string
  description: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 transition-colors',
        checked ? 'bg-primary-muted ring-primary/40' : 'bg-background ring-border hover:bg-muted/50'
      )}
    >
      <Checkbox checked={checked} onCheckedChange={v => onChange(!!v)} className="mt-0.5" />
      <div className="min-w-0">
        <div className="text-sm font-medium leading-tight">{label}</div>
        <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{description}</p>
      </div>
    </label>
  )
}
