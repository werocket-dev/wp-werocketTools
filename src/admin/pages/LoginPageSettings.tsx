import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { IconInfoCircle, IconLayoutColumns, IconPhoto, IconSquare } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import type { LoginPageSettings as TLoginPage } from '@/lib/types'
import { Spinner } from '../components/Spinner'
import { FigmaSlider } from '../components/layout-builder/FigmaSlider'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'
import { ColorField, MediaField, Section, SwitchRow } from '../components/form'

const FORM_ID = 'wr-form-login-page'

/** Couleurs du bouton de connexion WordPress par défaut (mode « Auto »). */
const WP_BUTTON = { bg: '#2271B1', text: '#FFFFFF' }
/** Fond gris de wp-login.php, utilisé sans image ni couleur. */
const WP_BACKGROUND = '#F0F0F1'

/** Champs calculés par le serveur : affichés, jamais renvoyés ni comptés comme modifiés. */
type Computed = Pick<TLoginPage, 'login_cover_url' | 'login_logo_url' | 'logo_url' | 'company_name' | 'ase_customizer'>
type FormValues = Omit<TLoginPage, keyof Computed>

const LAYOUTS = [
  { id: 'card', label: 'Carte centrée', hint: 'Formulaire dans une carte, sur une image plein écran.', icon: IconSquare },
  { id: 'split', label: 'Image à droite', hint: 'Formulaire à gauche, image sur la moitié droite.', icon: IconLayoutColumns },
] as const

export function LoginPageSettings() {
  const [loading, setLoading] = useState(true)
  const [computed, setComputed] = useState<Computed>({})
  const { handleSubmit, setValue, watch, reset } = useForm<FormValues>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const apply = useCallback((s: TLoginPage) => {
    const { login_cover_url, login_logo_url, logo_url, company_name, ase_customizer, ...values } = s
    reset(values)
    setComputed({ login_cover_url, login_logo_url, logo_url, company_name, ase_customizer })
    markClean()
  }, [reset, markClean])

  useEffect(() => {
    api.get<{ settings: TLoginPage }>('/settings/login_page')
      .then(r => apply(r.settings))
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
  }, [apply])

  async function onSubmit(data: FormValues) {
    await runSave(async () => {
      const res = await api.put<{ settings: TLoginPage }>('/settings/login_page', { settings: data })
      apply(res.settings)
    }, 'Page de connexion enregistrée')
  }

  if (loading) return <Spinner />

  const layout = watch('login_layout') === 'card' ? 'card' : 'split'
  const coverUrl = computed.login_cover_url ?? ''
  const ownLogoUrl = computed.login_logo_url ?? ''
  const logoUrl = ownLogoUrl || computed.logo_url || ''
  const showLogo = watch('login_show_logo') !== false
  const logoSize = Number(watch('login_logo_size') ?? 64)
  const buttonBg = watch('login_button_bg_color') ?? ''
  const buttonText = watch('login_button_text_color') ?? ''
  const backgroundColor = watch('login_background_color') ?? ''
  const hideRemember = !!watch('login_hide_remember')
  const hideBackLink = !!watch('login_hide_back_link')

  const formPreview = (
    <div className="flex w-full flex-col items-center gap-3">
      {showLogo && (
        <div className="flex items-center justify-center overflow-hidden" style={{ height: Math.round(logoSize * 0.6) }}>
          {logoUrl
            ? <img src={logoUrl} alt="" className="max-h-full max-w-[160px] object-contain" />
            : <span className="text-sm font-semibold text-foreground">{computed.company_name || 'Nom du site'}</span>}
        </div>
      )}
      <div className="w-full max-w-[200px] space-y-1.5" aria-hidden>
        <div className="h-2 w-1/2 rounded-full bg-muted" />
        <div className="h-7 rounded-lg bg-muted/50 ring-1 ring-border" />
        <div className="mt-3 h-2 w-1/2 rounded-full bg-muted" />
        <div className="h-7 rounded-lg bg-muted/50 ring-1 ring-border" />
        {!hideRemember && <div className="mt-2 h-2 w-1/3 rounded-full bg-muted" />}
        <div
          className="mt-3 flex h-8 items-center justify-center rounded-full text-[11px] font-semibold"
          // Couleurs du rendu réel : celles choisies, sinon celles de WordPress.
          style={{ backgroundColor: buttonBg || WP_BUTTON.bg, color: buttonText || WP_BUTTON.text }}
        >
          Se connecter
        </div>
        {!hideBackLink && <div className="mx-auto mt-3 h-2 w-2/5 rounded-full bg-muted" />}
      </div>
    </div>
  )

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {computed.ase_customizer && (
        <div role="status" className="flex items-start gap-3 rounded-2xl bg-muted px-4 py-3 text-[13px] text-muted-foreground">
          <IconInfoCircle className="mt-0.5 size-[18px] shrink-0" />
          <p>
            Pour l'instant, c'est <strong>Admin and Site Enhancements</strong> qui habille la page de connexion. Ses réglages ont été recopiés ici : ils prendront le relais dès que vous couperez « Personnalisation de la page de connexion » dans ASE.
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="min-w-0 space-y-4">
          <Section title="Mise en page" contentClassName="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {LAYOUTS.map(l => (
              <Button
                key={l.id}
                type="button"
                variant={layout === l.id ? 'secondary' : 'outline'}
                aria-pressed={layout === l.id}
                onClick={() => setValue('login_layout', l.id)}
                className={cn('h-auto flex-col items-start gap-1 whitespace-normal p-4 text-left', layout === l.id && 'ring-2 ring-primary')}
              >
                <span className="flex items-center gap-2 font-semibold"><l.icon className="size-4" />{l.label}</span>
                <span className="text-xs font-normal text-muted-foreground">{l.hint}</span>
              </Button>
            ))}
          </Section>

          <Section title="Logo" contentClassName="space-y-4">
            <SwitchRow
              label="Afficher un logo"
              description="Remplace le logo WordPress au-dessus du formulaire."
              checked={showLogo}
              onChange={v => setValue('login_show_logo', v)}
            />
            <div className={cn('space-y-4', !showLogo && 'pointer-events-none opacity-50')}>
              <div className="space-y-2">
                <MediaField
                  url={ownLogoUrl}
                  pickerTitle="Choisir le logo de la page de connexion"
                  pickLabel="Choisir un autre logo"
                  onChange={att => {
                    setValue('login_logo_id', att ? Number(att.id) : 0, { shouldDirty: true })
                    setComputed(c => ({ ...c, login_logo_url: att?.url ?? '' }))
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  {ownLogoUrl
                    ? 'Retirez ce logo pour revenir à celui d\'Infos société.'
                    : computed.logo_url
                      ? 'Sans autre choix, c\'est le logo d\'Infos société qui s\'affiche.'
                      : 'Aucun logo dans Infos société : sans autre choix, WordPress affiche le nom du site.'}
                </p>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium text-muted-foreground">Hauteur du logo</Label>
                <FigmaSlider
                  value={logoSize}
                  onChange={v => setValue('login_logo_size', v)}
                  min={32}
                  max={160}
                  presets={[32, 48, 64, 96, 128, 160]}
                />
              </div>
            </div>
          </Section>

          <Section
            title={layout === 'card' ? 'Image de fond' : 'Image de couverture'}
            description={layout === 'card' ? 'Couvre tout l\'écran derrière la carte. Au moins 1920 × 1080 px.' : 'Affichée dans la moitié droite de l\'écran. Paysage d\'au moins 1600 × 1200 px.'}
            contentClassName="space-y-4"
          >
            <MediaField
              url={coverUrl}
              pickerTitle="Choisir l'image de la page de connexion"
              pickLabel="Choisir une image"
              onChange={att => {
                setValue('login_cover_id', att ? Number(att.id) : 0, { shouldDirty: true })
                setComputed(c => ({ ...c, login_cover_url: att?.url ?? '' }))
              }}
            />
            {layout === 'card' && !coverUrl && (
              <ColorField label="Couleur de fond, sans image" fallback={WP_BACKGROUND} value={backgroundColor} onChange={v => setValue('login_background_color', v)} />
            )}
          </Section>

          <Section title="Bouton « Se connecter »" description="Laissez « Auto » pour garder les couleurs de WordPress." contentClassName="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ColorField label="Fond" fallback={WP_BUTTON.bg} value={buttonBg} onChange={v => setValue('login_button_bg_color', v)} />
            <ColorField label="Texte" fallback={WP_BUTTON.text} value={buttonText} onChange={v => setValue('login_button_text_color', v)} />
          </Section>

          <Section title="Éléments à masquer" description="Le choix de la langue est toujours masqué.">
            <SwitchRow
              label="« Se souvenir de moi »"
              description="Sans cette case, la session se ferme avec le navigateur (2 jours au plus) au lieu de durer 14 jours."
              checked={hideRemember}
              onChange={v => setValue('login_hide_remember', v)}
            />
            <SwitchRow
              label="« ← Aller sur le site »"
              description="Le lien vers la page d'accueil, sous le formulaire."
              checked={hideBackLink}
              onChange={v => setValue('login_hide_back_link', v)}
            />
          </Section>
        </div>

        <Card className="lg:sticky lg:top-12">
          <CardHeader>
            <CardTitle className="font-semibold">Aperçu</CardTitle>
            <CardDescription>Rendu indicatif de la page de connexion, mis à jour en direct.</CardDescription>
          </CardHeader>
          <CardContent>
            {layout === 'card' ? (
              <div
                className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-2xl bg-cover bg-center ring-1 ring-border"
                style={coverUrl ? { backgroundImage: `url(${coverUrl})` } : { backgroundColor: backgroundColor || WP_BACKGROUND }}
              >
                <div className="w-[46%] rounded-2xl bg-background p-4 shadow-xl">{formPreview}</div>
              </div>
            ) : (
              <div className="grid aspect-[16/10] grid-cols-2 overflow-hidden rounded-2xl bg-background ring-1 ring-border">
                <div className="flex items-center justify-center p-4">{formPreview}</div>
                <div
                  className="relative flex items-center justify-center bg-muted bg-cover bg-center"
                  style={coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined}
                >
                  {!coverUrl && (
                    <span className="flex flex-col items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <IconPhoto className="size-5" />
                      Image de couverture
                    </span>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </form>
  )
}
