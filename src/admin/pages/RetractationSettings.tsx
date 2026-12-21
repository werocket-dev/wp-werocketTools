import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { IconAlertTriangle, IconExternalLink, IconListDetails } from '@tabler/icons-react'
import { api, adminUrl } from '@/lib/api'
import { Spinner } from '../components/Spinner'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import type { RetractationSettings as TRetractationSettings } from '@/lib/types'
import { ColorField, Field, MediaField, Section, ShortcodeClipboard, SwitchRow } from '../components/form'

const FORM_ID = 'wr-form-retractation'

/** Chemin lisible d'une adresse complète (« /mon-compte/retractation/ »). */
function pathOf(url: string): string {
  try { return decodeURI(new URL(url).pathname) } catch { return url }
}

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
    }, 'Réglages de la rétractation enregistrés')
  }

  if (loading) return <Spinner />

  const accountUrl = watch('account_url') ?? ''
  const companyLogo = watch('company_logo_url') ?? ''
  const ownLogo = watch('email_logo_url') ?? ''

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">

      <div role="alert" className="flex items-start gap-3 rounded-3xl bg-warning-muted p-5 text-warning">
        <IconAlertTriangle className="mt-0.5 size-5 shrink-0" />
        <div className="space-y-1">
          <p className="text-sm font-semibold">À valider par un juriste avant la mise en ligne</p>
          <p className="text-[13px] leading-relaxed">
            Ce module s'inscrit dans la continuité du droit existant (Code de la consommation, art. <strong>L221-18 et s.</strong> ; formulaire type <strong>R221-1</strong> ; accusé de réception sur support durable <strong>L221-21</strong>). La date d'entrée en application et la rédaction des CGV doivent être validées par un juriste.
          </p>
        </div>
      </div>

      {/* ─── Où se trouve le formulaire ─── */}
      <Section
        title="Formulaire de rétractation"
        description="Vos clients le trouvent dans leur espace client, rubrique « Rétractation »."
        action={
          <Button type="button" variant="outline" size="sm" asChild>
            <a href={adminUrl('admin.php?page=wr-retractations')}>
              <IconListDetails />
              Voir les demandes
            </a>
          </Button>
        }
      >
        {accountUrl && (
          <Field label="Adresse du formulaire (clients connectés)">
            <a
              href={accountUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              {pathOf(accountUrl)}
              <IconExternalLink size={14} />
            </a>
          </Field>
        )}
        <Separator />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Pour les visiteurs sans compte</p>
            <p className="text-[13px] text-muted-foreground">
              Placez ce shortcode sur une page publique (liée depuis le pied de page ou les CGV). Le client saisit son numéro de commande et son email pour accéder au formulaire.
            </p>
          </div>
          <ShortcodeClipboard code="[wr_retractation]" />
        </div>
      </Section>

      {/* ─── Notification à la boutique ─── */}
      <Section title="Prévenir la boutique" description="Un email à chaque nouvelle demande.">
        <SwitchRow
          label="Recevoir un email à chaque demande"
          checked={!!watch('merchant_notify')}
          onChange={v => setValue('merchant_notify', v)}
        />
        <Field label="Adresse qui reçoit l'email" hint="Vide : l'adresse email d'administration du site.">
          <Input {...register('merchant_email')} type="email" placeholder="contact@monsite.fr" disabled={!watch('merchant_notify')} />
        </Field>
      </Section>

      {/* ─── Apparence ─── */}
      <Section title="Apparence" description="Couleurs du formulaire et des emails (accusé de réception au client, notification à la boutique).">
        <ColorField
          label="Couleur du formulaire"
          description="Titre, étapes, boutons."
          value={watch('frontend_color')}
          onChange={v => setValue('frontend_color', v)}
        />
        <Separator />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <ColorField
            label="Couleur des emails"
            description="Bandeau, référence, liens."
            value={watch('email_color')}
            onChange={v => setValue('email_color', v)}
          />
          <ColorField
            label="Fond des emails"
            description="Autour du contenu."
            value={watch('email_bg_color')}
            onChange={v => setValue('email_bg_color', v)}
          />
          <ColorField
            label="Fond du contenu"
            description="Le bloc central."
            value={watch('email_surface_color')}
            onChange={v => setValue('email_surface_color', v)}
          />
        </div>
        <Field
          label="Logo des emails"
          hint={ownLogo
            ? 'Format conseillé : PNG ou SVG, 80 px de haut maximum.'
            : companyLogo
              ? 'Aucun logo choisi : celui d\'Infos société est utilisé dans les emails.'
              : 'Aucun logo : le nom du site s\'affiche à la place. Ajoutez-en un ici ou dans Infos société.'}
        >
          <MediaField
            url={ownLogo}
            pickerTitle="Choisir le logo des emails"
            alt="Logo des emails"
            onChange={att => {
              setValue('email_logo_id', att?.id ?? 0)
              setValue('email_logo_url', att?.url ?? '')
            }}
          />
        </Field>
      </Section>
    </form>
  )
}
