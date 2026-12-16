import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import {
  IconSettings, IconShieldCheck, IconBell, IconExternalLink,
  IconClipboardList, IconCode, IconAlertTriangle, IconPalette, IconPhoto,
} from '@tabler/icons-react'
import { api } from '@/lib/api'
import { Spinner } from '../components/Spinner'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import type { RetractationSettings as TRetractationSettings } from '@/lib/types'
import { ColorField, Field, MediaField, SwitchRow } from '../components/form'

const FORM_ID = 'wr-form-retractation'

export function RetractationSettings() {
  const [loading, setLoading] = useState(true)
  const { register, handleSubmit, setValue, watch, reset } = useForm<TRetractationSettings>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  useEffect(() => {
    api.get<{ settings: TRetractationSettings }>('/settings/retractation')
      .then(data => { reset(data.settings); markClean() })
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
  }, [reset, markClean])

  async function onSubmit(data: TRetractationSettings) {
    await runSave(async () => {
      const res = await api.put<{ settings: TRetractationSettings }>('/settings/retractation', { settings: data })
      reset(res.settings)
      markClean()
    }, 'Réglages enregistrés')
  }


  if (loading) return <Spinner />

  const slug = watch('endpoint_slug') ?? 'retractation'
  const siteUrl = window.location.origin

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">

      <div
        role="alert"
        className="relative overflow-hidden rounded-2xl border border-amber-300 bg-gradient-to-br from-amber-50 to-amber-100/60 shadow-sm dark:border-amber-800/60 dark:from-amber-950/40 dark:to-amber-900/30"
      >
        <div className="absolute left-0 inset-y-0 w-1.5 bg-amber-500 dark:bg-amber-400" aria-hidden />
        <div className="flex items-start gap-4 px-5 py-4 pl-6">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white shadow ring-4 ring-amber-200/70 dark:bg-amber-400 dark:text-amber-950 dark:ring-amber-700/40">
            <IconAlertTriangle className="size-5" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
              À valider par un juriste avant mise en production
            </p>
            <p className="text-[13px] leading-relaxed text-amber-800/90 dark:text-amber-200/90">
              Ce module s'inscrit dans la continuité du droit existant (Code de la consommation, art. <strong>L221-18 et s.</strong> ; formulaire type <strong>R221-1</strong> ; AR support durable <strong>L221-21</strong>). La date d'entrée en application et la rédaction des CGV doivent être validées par un juriste.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3 font-bold"><div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0"><IconSettings size={16} /></div> Page publique</CardTitle>
            <CardDescription>La page du formulaire, dans l'espace client « Mon compte ».</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Titre de la page">
              <Input {...register('page_title')} placeholder="Demande de rétractation" />
            </Field>
            <Field label="Adresse de la page (fin de l'URL)">
              <Input {...register('endpoint_slug')} placeholder="retractation" />
              <p className="text-[11px] text-muted-foreground mt-1.5">
                Après modification, allez dans <strong>Réglages → Permaliens</strong> et cliquez sur Enregistrer pour rafraîchir les URLs.
              </p>
            </Field>
            <SwitchRow
              label="Afficher la notice légale"
              description="Phrase introductive rappelant le droit de rétractation au-dessus du formulaire."
              checked={!!watch('show_legal_notice')}
              onChange={v => setValue('show_legal_notice', v)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-3 font-bold"><div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0"><IconBell size={16} /></div> Notifications marchand</CardTitle>
            <CardDescription>Email reçu à chaque nouvelle demande</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <SwitchRow
              label="Notifier le marchand"
              description="Envoie un email à chaque nouvelle demande de rétractation."
              checked={!!watch('merchant_notify')}
              onChange={v => setValue('merchant_notify', v)}
            />
            <Field label="Email marchand (optionnel)">
              <Input {...register('merchant_email')} type="email" placeholder="admin@monsite.fr" />
              <p className="text-[11px] text-muted-foreground mt-1.5">
                Si vide, l'email d'administration WordPress est utilisé.
              </p>
            </Field>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3 font-bold"><div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0"><IconPalette size={16} /></div> Identité visuelle</CardTitle>
          <CardDescription>Couleurs d'accent et logo email pour aligner le module à votre marque</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">

          {/* ── Formulaire client ── */}
          <section>
            <div className="flex items-center gap-1.5 mb-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Formulaire client (Mon compte)
              </span>
              <span className="h-px flex-1 bg-border/60" />
            </div>
            <ColorField
              label="Couleur d'accent"
              description="Titre italique, étapes, boutons, focus, ticket de référence."
              value={watch('frontend_color') ?? '#0F766E'}
              onChange={v => setValue('frontend_color', v)}
            />
          </section>

          {/* ── Emails ── */}
          <section>
            <div className="flex items-center gap-1.5 mb-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Emails (client + marchand)
              </span>
              <span className="h-px flex-1 bg-border/60" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ColorField
                label="Couleur d'accent"
                description="Barre, ticket, badges, liens."
                value={watch('email_color') ?? '#0F766E'}
                onChange={v => setValue('email_color', v)}
              />
              <ColorField
                label="Couleur de fond"
                description="Arrière-plan général de l'email (autour du panneau)."
                value={watch('email_bg_color') ?? '#FAF8F4'}
                onChange={v => setValue('email_bg_color', v)}
              />
              <ColorField
                label="Couleur du panneau"
                description="Carte centrale qui contient le contenu."
                value={watch('email_surface_color') ?? '#FFFFFF'}
                onChange={v => setValue('email_surface_color', v)}
              />
            </div>

            <div className="mt-5">
              <Label className="text-xs text-muted-foreground flex items-center gap-1.5 mb-2">
                <IconPhoto size={13} />
                Logo en en-tête
              </Label>
              <MediaField
                url={watch('email_logo_url')}
                pickerTitle="Choisir le logo pour les emails"
                alt="Logo des emails"
                onChange={att => {
                  setValue('email_logo_id', att?.id ?? 0)
                  setValue('email_logo_url', att?.url ?? '')
                }}
              />
              <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
                Format conseillé : PNG/SVG, hauteur ≤ 80px. Si vide, le nom du site est affiché en texte.
              </p>
            </div>
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3 font-bold"><div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0"><IconClipboardList size={16} /></div> Accès rapides</CardTitle>
          <CardDescription>Liens vers le formulaire public et l'écran de gestion</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Button type="button" variant="outline" asChild className="h-auto py-3 justify-start text-left">
            <a href={`${siteUrl}/mon-compte/${slug}/`} target="_blank" rel="noreferrer noopener">
              <div className="flex flex-col items-start gap-0.5">
                <span className="flex items-center gap-1.5 font-medium">
                  <IconExternalLink size={14} />
                  Page client (Mon compte)
                </span>
                <span className="text-[11px] text-muted-foreground font-normal truncate">
                  /mon-compte/{slug}/
                </span>
              </div>
            </a>
          </Button>

          <Button type="button" variant="outline" asChild className="h-auto py-3 justify-start text-left">
            <a href={`${siteUrl}/wp-admin/admin.php?page=wr-retractations`}>
              <div className="flex flex-col items-start gap-0.5">
                <span className="flex items-center gap-1.5 font-medium">
                  <IconShieldCheck size={14} />
                  Gérer les demandes
                </span>
                <span className="text-[11px] text-muted-foreground font-normal">
                  WooCommerce → Rétractations
                </span>
              </div>
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3 font-bold"><div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0"><IconCode size={16} /></div> Shortcode invité</CardTitle>
          <CardDescription>Pour offrir le formulaire aux visiteurs non connectés</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Insérez ce shortcode sur une page publique :
          </p>
          <code className="block bg-muted text-foreground px-3 py-2 rounded-md font-mono text-sm">
            [wr_retractation]
          </code>
          <p className="text-xs text-muted-foreground">
            Le client saisit son numéro de commande + email pour ouvrir l'étape 2 (sélection des articles).
            Idéal pour une page « Rétractation » référencée dans le footer / les CGV.
          </p>
        </CardContent>
      </Card>

    </form>
  )
}




