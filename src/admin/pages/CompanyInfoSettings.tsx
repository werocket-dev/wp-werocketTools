import { useEffect, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { toast } from 'sonner'
import {
  IconAlertTriangle, IconBuildingSkyscraper, IconExternalLink, IconFileText, IconGavel,
  IconLoader2, IconMapPin, IconReceipt2, IconSearch, IconShieldLock,
} from '@tabler/icons-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { api } from '@/lib/api'
import { Spinner } from '../components/Spinner'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import { LegalPageEditor } from '../components/LegalPageEditor'
import type { CompanyInfoSettings as TCompanyInfo, CompanyVariable } from '@/lib/types'
import { Field, MediaField, Section } from '../components/form'

const FORM_ID = 'wr-form-company-info'

type TabId = 'identity' | 'contact' | 'legal'
const SECTION_TO_TAB: Record<string, TabId> = {
  identity: 'identity', branding: 'identity', contact: 'contact', legal: 'legal',
}

/** Champs calculés par le serveur : jamais comptés comme modifiés. */
type FormValues = Omit<TCompanyInfo, 'logo_url'>

interface LookupResponse {
  found: boolean
  data: Partial<TCompanyInfo> | null
}

const EMPTY: FormValues = {
  siren: '', siret: '', name: '', commercial_name: '', legal_form: '',
  capital: '', rcs: '', vat: '', ape_code: '', ape_label: '',
  director: '', creation_date: '',
  street: '', postal_code: '', city: '', country: 'France',
  phone: '', email: '', website: '', logo_id: 0,
  legal_mentions: '', legal_privacy: '', legal_cgv: '',
}

export function CompanyInfoSettings() {
  const [loading, setLoading] = useState(true)
  const [variables, setVariables] = useState<CompanyVariable[]>([])
  const [logoUrl, setLogoUrl] = useState('')
  const [lookupValue, setLookupValue] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  /** Champs remplis par la dernière recherche dans l'annuaire (badge « INSEE »). */
  const [fromInsee, setFromInsee] = useState<Set<string>>(new Set())
  const [tab, setTab] = useState<TabId>(
    SECTION_TO_TAB[new URLSearchParams(window.location.search).get('section') ?? ''] ?? 'identity'
  )

  const { register, handleSubmit, setValue, reset, control, watch } = useForm<FormValues>({ defaultValues: EMPTY })
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  function apply(settings: TCompanyInfo) {
    const { logo_url, ...values } = settings
    reset({ ...EMPTY, ...values })
    setLogoUrl(logo_url || '')
    markClean()
  }

  useEffect(() => {
    api.get<{ settings: TCompanyInfo }>('/settings/company_info')
      .then(s => {
        apply(s.settings)
        setLookupValue(s.settings.siret || s.settings.siren || '')
      })
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))

    // Non bloquant : sans la liste, l'éditeur des pages légales reste utilisable.
    api.get<{ variables: CompanyVariable[] }>('/company-info/variables')
      .then(v => setVariables(v.variables))
      .catch(() => setVariables([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function onSubmit(data: FormValues) {
    await runSave(async () => {
      const resp = await api.put<{ settings: TCompanyInfo }>('/settings/company_info', { settings: data })
      apply(resp.settings)
      setFromInsee(new Set())
    }, 'Infos société enregistrées')
  }

  async function handleLookup() {
    const identifier = lookupValue.replace(/\D/g, '')
    if (identifier.length !== 9 && identifier.length !== 14) {
      toast.error('Saisissez un SIREN (9 chiffres) ou un SIRET (14 chiffres)')
      return
    }
    setLookingUp(true)
    try {
      const res = await api.post<LookupResponse>('/company-info/lookup', { identifier })
      if (!res.found || !res.data) {
        toast.error('Aucune entreprise trouvée pour ce numéro')
        return
      }
      const filled = Object.entries(res.data).filter(([, v]) => v !== undefined && v !== null && v !== '')
      filled.forEach(([key, val]) => setValue(key as keyof FormValues, val as never))
      setFromInsee(new Set(filled.map(([k]) => k)))
      toast.success(`${res.data.name || 'Société'} trouvée : ${filled.length} champs remplis`, {
        description: 'Vérifiez-les puis enregistrez.',
      })
    } catch (e) {
      toast.error('La recherche a échoué', { description: e instanceof Error ? e.message : undefined })
    } finally {
      setLookingUp(false)
    }
  }

  if (loading) return <Spinner />

  /** Champ texte d'Infos société, avec le badge « INSEE » s'il vient de l'annuaire. */
  const text = (name: keyof FormValues, label: string, placeholder?: string, type = 'text') => (
    <Field
      label={<span className="inline-flex items-center gap-1.5">{label}{fromInsee.has(name) && <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">INSEE</Badge>}</span>}
    >
      <Input type={type} {...register(name)} placeholder={placeholder} />
    </Field>
  )

  const identityMissing = !watch('name') && !watch('siret') && !watch('siren')

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <Tabs value={tab} onValueChange={v => setTab(v as TabId)}>
        <TabsList>
          <TabsTrigger value="identity"><IconBuildingSkyscraper className="size-4" />Identité</TabsTrigger>
          <TabsTrigger value="contact"><IconMapPin className="size-4" />Coordonnées</TabsTrigger>
          <TabsTrigger value="legal"><IconFileText className="size-4" />Pages légales</TabsTrigger>
        </TabsList>

        {/* ───── Identité ───── */}
        <TabsContent value="identity" className="mt-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-4">
              {identityMissing && (
                <div role="alert" className="flex gap-3 rounded-3xl bg-destructive p-4 text-background">
                  <IconAlertTriangle className="mt-0.5 size-5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">La société du client n'est pas renseignée</p>
                    <p className="mt-0.5 text-[13px] text-background/85">
                      Saisissez son SIRET ci-dessous : elle deviendra l'éditeur des mentions légales et le responsable du traitement dès l'enregistrement.
                    </p>
                  </div>
                </div>
              )}

              <Section
                title="Retrouver la société"
                description={
                  <>
                    Les informations officielles sont récupérées dans{' '}
                    <a href="https://annuaire-entreprises.data.gouv.fr/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
                      l'annuaire des entreprises <IconExternalLink className="size-3" />
                    </a>
                    {' '}(INSEE).
                  </>
                }
              >
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="SIRET ou SIREN du client" className="min-w-[240px] flex-1">
                    <Input
                      value={lookupValue}
                      onChange={e => setLookupValue(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void handleLookup() } }}
                      placeholder="912 345 678 00017"
                      inputMode="numeric"
                    />
                  </Field>
                  <Button type="button" onClick={handleLookup} disabled={lookingUp}>
                    {lookingUp ? <IconLoader2 className="size-4 animate-spin" /> : <IconSearch className="size-4" />}
                    Rechercher
                  </Button>
                </div>
              </Section>

              <Section title="Identité juridique" contentClassName="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {text('name', 'Raison sociale', 'Société Exemple SAS')}
                  {text('commercial_name', 'Nom commercial', 'Facultatif')}
                  {text('legal_form', 'Forme juridique', 'SAS, SARL, EURL…')}
                  {text('capital', 'Capital social', '10 000 €')}
                  {text('siren', 'SIREN', '9 chiffres')}
                  {text('siret', 'SIRET du siège', '14 chiffres')}
                  {text('vat', 'N° de TVA intracommunautaire', 'FR12345678901')}
                  {text('rcs', 'RCS', 'RCS Paris 552 100 554')}
                  {text('ape_code', 'Code APE', '4520A')}
                  {text('ape_label', 'Activité (libellé APE)', 'Entretien de véhicules légers')}
                  {text('director', 'Représentant légal', 'Prénom Nom')}
                  {text('creation_date', 'Date de création', '2019-06-12')}
                </div>
                <p className="text-xs text-muted-foreground">
                  Le nom commercial est celui affiché aux visiteurs. Laissé vide, la raison sociale est utilisée.
                </p>
              </Section>

              <Section title="Logo" description="Affiché dans les emails envoyés aux clients et sur la page de connexion.">
                <MediaField
                  url={logoUrl}
                  pickerTitle="Choisir le logo de la société"
                  pickLabel="Choisir dans la médiathèque"
                  alt="Logo"
                  onChange={att => {
                    setValue('logo_id', att ? Number(att.id) : 0)
                    setLogoUrl(att?.url ?? '')
                  }}
                />
              </Section>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-12">
              <MentionsPreview values={watch()} />
              <WhereUsed />
            </aside>
          </div>
        </TabsContent>

        {/* ───── Coordonnées ───── */}
        <TabsContent value="contact" className="mt-4 space-y-4">
          <Section title="Adresse du siège" contentClassName="grid grid-cols-1 gap-4 md:grid-cols-[2fr_1fr_2fr]">
            <div className="md:col-span-3">{text('street', 'Rue', '12 rue de la Paix')}</div>
            {text('postal_code', 'Code postal', '75002')}
            {text('city', 'Ville', 'Paris')}
            {text('country', 'Pays', 'France')}
          </Section>
          <Section title="Contact" description="Repris dans les mentions légales, la politique de confidentialité et le pied de page." contentClassName="grid grid-cols-1 gap-4 md:grid-cols-3">
            {text('phone', 'Téléphone', '01 23 45 67 89', 'tel')}
            {text('email', 'Email', 'contact@exemple.fr', 'email')}
            {text('website', 'Site web', 'https://exemple.fr', 'url')}
          </Section>
        </TabsContent>

        {/* ───── Pages légales ───── */}
        <TabsContent value="legal" className="mt-4 space-y-4">
          <p className="rounded-2xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
            Chaque texte s'affiche avec son <strong className="text-foreground">shortcode</strong>, à placer dans la page WordPress correspondante.
            Les variables comme <code className="rounded bg-background px-1 py-0.5 font-mono text-[11px]">{'{company.name}'}</code> sont
            remplacées par les valeurs des onglets Identité et Coordonnées.
          </p>

          <Tabs defaultValue="mentions">
            <TabsList>
              <TabsTrigger value="mentions"><IconGavel className="size-4" />Mentions légales</TabsTrigger>
              <TabsTrigger value="privacy"><IconShieldLock className="size-4" />Confidentialité</TabsTrigger>
              <TabsTrigger value="cgv"><IconReceipt2 className="size-4" />CGV / CGU</TabsTrigger>
            </TabsList>
            {([
              ['mentions', 'legal_mentions', 'Mentions légales', 'Obligatoires pour tout site professionnel (LCEN 2004).'],
              ['privacy', 'legal_privacy', 'Politique de confidentialité', 'Obligatoire dès que le site collecte des données personnelles (RGPD).'],
              ['cgv', 'legal_cgv', 'CGV / CGU', 'Conditions générales de vente ou d\'utilisation.'],
            ] as const).map(([type, name, title, description]) => (
              <TabsContent key={type} value={type} className="mt-4">
                <Controller
                  control={control}
                  name={name}
                  render={({ field }) => (
                    <LegalPageEditor
                      title={title}
                      description={description}
                      shortcode={`[werocket_legal type="${type}"]`}
                      value={field.value || ''}
                      onChange={field.onChange}
                      variables={variables}
                    />
                  )}
                />
              </TabsContent>
            ))}
          </Tabs>
        </TabsContent>
      </Tabs>
    </form>
  )
}

/** Comment les valeurs saisies apparaîtront dans les mentions légales. */
function MentionsPreview({ values }: { values: FormValues }) {
  const v = (x: string, empty = 'à compléter') =>
    x ? <mark className="rounded bg-primary-muted px-1 text-foreground">{x}</mark> : <span className="italic text-destructive">{empty}</span>
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Aperçu des mentions légales</CardTitle>
        <CardDescription>Les valeurs surlignées viennent de cette page.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground">1. Éditeur du site</p>
        <p>Le site est édité par {v(values.name)}{values.legal_form && <>, {v(values.legal_form)}</>}{values.capital && <> au capital de {v(values.capital)}</>}.</p>
        <p>SIRET : {v(values.siret || values.siren)}</p>
        {values.vat && <p>TVA : {v(values.vat)}</p>}
        <p>Siège : {v([values.street, [values.postal_code, values.city].filter(Boolean).join(' ')].filter(Boolean).join(', '))}</p>
        <p>Directeur ou directrice de la publication : {v(values.director)}</p>
      </CardContent>
    </Card>
  )
}

function WhereUsed() {
  const rows: [string, string][] = [
    ['Mentions légales', 'Éditeur du site, directeur de la publication'],
    ['Politique de confidentialité', 'Responsable du traitement des données'],
    ['Emails de rétractation', 'En-tête et pied des emails envoyés aux clients'],
    ['Breakdance', 'Données dynamiques « Infos société » (pied de page, contact)'],
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Où ces informations sont utilisées</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map(([title, detail]) => (
          <div key={title}>
            <p className="text-sm font-medium text-foreground">{title}</p>
            <p className="text-xs text-muted-foreground">{detail}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
