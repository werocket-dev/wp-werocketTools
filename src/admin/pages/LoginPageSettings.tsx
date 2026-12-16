import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { IconPhoto } from '@tabler/icons-react'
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

/** Champs calculés par le serveur : affichés, jamais renvoyés ni comptés comme modifiés. */
type Computed = Pick<TLoginPage, 'login_cover_url' | 'logo_url' | 'company_name'>
type FormValues = Omit<TLoginPage, keyof Computed>

export function LoginPageSettings() {
  const [loading, setLoading] = useState(true)
  const [computed, setComputed] = useState<Computed>({})
  const { handleSubmit, setValue, watch, reset } = useForm<FormValues>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const apply = useCallback((s: TLoginPage) => {
    const { login_cover_url, logo_url, company_name, ...values } = s
    reset(values)
    setComputed({ login_cover_url, logo_url, company_name })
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

  const coverUrl = computed.login_cover_url ?? ''
  const logoUrl = computed.logo_url ?? ''
  const showLogo = watch('login_show_logo') !== false
  const logoSize = Number(watch('login_logo_size') ?? 64)
  const buttonBg = watch('login_button_bg_color') ?? ''
  const buttonText = watch('login_button_text_color') ?? ''

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)}>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="min-w-0 space-y-4">
          <Section title="Logo" description="Le logo est celui d'Infos société : il se change là-bas." contentClassName="space-y-4">
            <SwitchRow
              label="Afficher le logo"
              description="Remplace le logo WordPress au-dessus du formulaire."
              checked={showLogo}
              onChange={v => setValue('login_show_logo', v)}
            />
            {!logoUrl && showLogo && (
              <p className="text-xs text-warning">
                Aucun logo dans Infos société : WordPress affiche le nom du site à la place.
              </p>
            )}
            <div className={cn('space-y-2', !showLogo && 'pointer-events-none opacity-50')}>
              <Label className="text-xs font-medium text-muted-foreground">Taille du logo</Label>
              <FigmaSlider
                value={logoSize}
                onChange={v => setValue('login_logo_size', v)}
                min={32}
                max={160}
                presets={[32, 48, 64, 96, 128, 160]}
              />
            </div>
          </Section>

          <Section title="Image de couverture" description="Affichée dans la moitié droite de l'écran. Paysage d'au moins 1600 × 1200 px." contentClassName="space-y-3">
            <MediaField
              url={coverUrl}
              pickerTitle="Choisir l'image de la page de connexion"
              pickLabel="Choisir une image"
              onChange={att => {
                setValue('login_cover_id', att ? Number(att.id) : 0)
                setComputed(c => ({ ...c, login_cover_url: att?.url ?? '' }))
              }}
            />
          </Section>

          <Section title="Bouton « Se connecter »" description="Laissez « Auto » pour garder les couleurs de WordPress." contentClassName="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ColorField label="Fond" fallback={WP_BUTTON.bg} value={buttonBg} onChange={v => setValue('login_button_bg_color', v)} />
            <ColorField label="Texte" fallback={WP_BUTTON.text} value={buttonText} onChange={v => setValue('login_button_text_color', v)} />
          </Section>
        </div>

        <Card className="lg:sticky lg:top-12">
          <CardHeader>
            <CardTitle className="font-semibold">Aperçu</CardTitle>
            <CardDescription>Rendu indicatif de la page de connexion, mis à jour en direct.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid aspect-[16/10] grid-cols-2 overflow-hidden rounded-2xl bg-background ring-1 ring-border">
              <div className="flex flex-col items-center justify-center gap-3 p-4">
                {showLogo && (
                  <div className="flex items-center justify-center overflow-hidden" style={{ height: Math.round(logoSize * 0.75) }}>
                    {logoUrl
                      ? <img src={logoUrl} alt="" className="max-h-full max-w-[180px] object-contain" />
                      : <span className="text-sm font-semibold text-foreground">{computed.company_name || 'Nom du site'}</span>}
                  </div>
                )}
                <div className="w-full max-w-[200px] space-y-1.5" aria-hidden>
                  <div className="h-2 rounded-full bg-muted" />
                  <div className="h-7 rounded-lg bg-muted/50 ring-1 ring-border" />
                  <div className="mt-3 h-2 rounded-full bg-muted" />
                  <div className="h-7 rounded-lg bg-muted/50 ring-1 ring-border" />
                  <div
                    className="mt-3 flex h-8 items-center justify-center rounded-full text-[11px] font-semibold"
                    // Couleurs du rendu réel : celles choisies, sinon celles de WordPress.
                    style={{ backgroundColor: buttonBg || WP_BUTTON.bg, color: buttonText || WP_BUTTON.text }}
                  >
                    Se connecter
                  </div>
                </div>
              </div>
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
          </CardContent>
        </Card>
      </div>
    </form>
  )
}
