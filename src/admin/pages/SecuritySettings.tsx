import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { IconAlertTriangle, IconCopy, IconDice5, IconExternalLink, IconInfoCircle } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import { Spinner } from '../components/Spinner'
import { Field, Section, SwitchRow } from '../components/form'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'

const FORM_ID = 'wr-form-security'

interface FormValues {
  login_url_enabled: boolean
  login_slug: string
  redirect_slug: string
  limit_login_enabled: boolean
  login_max_attempts: number
  login_lock_minutes: number
  login_max_lockouts: number
  hide_author_slugs: boolean
  email_shortcode: boolean
}
interface Computed {
  home_url: string
  login_url: string
  managed_by: 'werocket' | 'ase' | 'none'
  ase_limit: boolean
  ase_authors: boolean
  ase_email: boolean
  kill_switch: boolean
  changed_at: number
}
type Settings = FormValues & Computed

/** 16 lettres et chiffres tirés au hasard par le navigateur (même format que le serveur). */
function randomSlug(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const s = Array.from(bytes, b => alphabet[b % 36]).join('')
  return /^\d/.test(s) ? 'w' + s.slice(1) : s
}

function Notice({ tone = 'muted', children }: { tone?: 'muted' | 'warning'; children: React.ReactNode }) {
  return (
    <div role="status" className={cn('flex items-start gap-3 rounded-2xl px-4 py-3 text-[13px]', tone === 'warning' ? 'bg-warning-muted text-warning' : 'bg-muted text-muted-foreground')}>
      {tone === 'warning' ? <IconAlertTriangle className="mt-0.5 size-[18px] shrink-0" /> : <IconInfoCircle className="mt-0.5 size-[18px] shrink-0" />}
      <div>{children}</div>
    </div>
  )
}

export function SecuritySettings() {
  const [loading, setLoading] = useState(true)
  const [computed, setComputed] = useState<Computed | null>(null)
  const [savedSlug, setSavedSlug] = useState('')
  const { register, handleSubmit, reset, watch, setValue } = useForm<FormValues>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const apply = useCallback((s: Settings) => {
    const { home_url, login_url, managed_by, ase_limit, ase_authors, ase_email, kill_switch, changed_at, ...values } = s
    reset(values)
    setComputed({ home_url, login_url, managed_by, ase_limit, ase_authors, ase_email, kill_switch, changed_at })
    setSavedSlug(values.login_slug)
    markClean()
  }, [reset, markClean])

  useEffect(() => {
    api.get<{ settings: Settings }>('/settings/security')
      .then(r => apply(r.settings))
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
  }, [apply])

  async function onSubmit(data: FormValues) {
    await runSave(async () => {
      const res = await api.put<{ settings: Settings }>('/settings/security', {
        settings: {
          ...data,
          login_max_attempts: Number(data.login_max_attempts),
          login_lock_minutes: Number(data.login_lock_minutes),
          login_max_lockouts: Number(data.login_max_lockouts),
        },
      })
      apply(res.settings)
    }, 'Réglages de sécurité enregistrés')
  }

  if (loading || !computed) return <Spinner />

  const enabled = watch('login_url_enabled')
  const slug = watch('login_slug') ?? ''
  const limit = watch('limit_login_enabled')
  const fullUrl = `${computed.home_url}${slug}/`
  const byAse = computed.managed_by === 'ase'
  const recentlyChanged = computed.changed_at > 0 && Date.now() / 1000 - computed.changed_at < 7 * 86400

  async function copy(text: string) {
    if (await copyToClipboard(text)) toast.success('Adresse copiée')
    else toast.error('Copie impossible')
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="max-w-3xl space-y-4">
      <Section
        title="Adresse de connexion"
        description="La page de connexion n'est plus à l'adresse connue de tous (wp-login.php) : les robots qui essaient des mots de passe ne la trouvent pas."
      >
        {computed.kill_switch && (
          <Notice tone="warning">
            L'adresse personnalisée est coupée par la ligne <code>WEROCKET_DISABLE_LOGIN_URL</code> du fichier wp-config.php. Retirez-la une fois le problème réglé.
          </Notice>
        )}
        {byAse && (
          <Notice>
            Pour l'instant, c'est <strong>Admin and Site Enhancements</strong> qui gère l'adresse de connexion. Les réglages ci-dessous ont été recopiés depuis ASE : ils prendront le relais, avec la même adresse, dès que vous couperez « Modifier l'URL de connexion » dans ASE.
          </Notice>
        )}

        <div className="rounded-2xl bg-muted p-4">
          <p className="text-xs text-muted-foreground">Adresse de connexion actuelle</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-sm font-medium text-foreground">{computed.login_url}</code>
            <Button type="button" variant="outline" size="sm" onClick={() => copy(computed.login_url)}><IconCopy className="size-4" />Copier</Button>
          </div>
          {recentlyChanged && (
            <p className="mt-2 text-xs text-warning">
              Adresse changée le {new Date(computed.changed_at * 1000).toLocaleDateString('fr-FR')} : transmettez-la aux personnes qui se connectent à ce site.
            </p>
          )}
        </div>

        <SwitchRow
          label="Utiliser une adresse de connexion personnalisée"
          description="Les anciennes adresses (wp-login.php, /wp-admin/ hors connexion, /login, /admin) renvoient vers une page introuvable."
          checked={!!enabled}
          onChange={v => {
            setValue('login_url_enabled', v)
            if (v && !slug) setValue('login_slug', randomSlug())
          }}
        />

        <div className={cn('space-y-4', !enabled && 'pointer-events-none opacity-50')}>
          <Field
            label="Nouvelle adresse"
            hint="Lettres minuscules, chiffres, tirets : 4 caractères au moins. Une chaîne aléatoire est la plus sûre."
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">{computed.home_url}</span>
              <Input {...register('login_slug')} className="w-56" autoComplete="off" spellCheck={false} />
              <Button type="button" variant="outline" size="sm" onClick={() => setValue('login_slug', randomSlug())}>
                <IconDice5 className="size-4" />Générer
              </Button>
            </div>
          </Field>
          {slug !== savedSlug && enabled && (
            <Notice tone="warning">
              Après l'enregistrement, l'ancienne adresse ne fonctionnera plus. Nouvelle adresse : <strong className="break-all">{fullUrl}</strong>
            </Notice>
          )}
          <Field label="Rediriger les anciennes adresses vers" hint="Une adresse qui n'existe pas affiche la page « introuvable » du site.">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">{computed.home_url}</span>
              <Input {...register('redirect_slug')} className="w-56" autoComplete="off" spellCheck={false} />
            </div>
          </Field>
        </div>

        <p className="text-xs text-muted-foreground">
          Bloqué dehors ? Ajoutez <code>define('WEROCKET_DISABLE_LOGIN_URL', true);</code> dans wp-config.php : la connexion revient sur wp-login.php.
        </p>
      </Section>

      <Section title="Tentatives de connexion" description="Bloque pour un temps une adresse internet qui se trompe trop souvent de mot de passe.">
        {computed.ase_limit && (
          <Notice>Admin and Site Enhancements limite encore les tentatives sur ce site ; ces réglages prendront le relais quand vous couperez la fonction dans ASE.</Notice>
        )}
        <SwitchRow
          label="Limiter les tentatives de connexion"
          checked={!!limit}
          onChange={v => setValue('limit_login_enabled', v)}
        />
        <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-3', !limit && 'pointer-events-none opacity-50')}>
          <Field label="Essais avant blocage"><Input type="number" min={2} max={20} {...register('login_max_attempts')} /></Field>
          <Field label="Durée du blocage (minutes)"><Input type="number" min={5} max={1440} {...register('login_lock_minutes')} /></Field>
          <Field label="Blocages avant 24 h" hint="Après autant de blocages, l'adresse est bloquée une journée."><Input type="number" min={1} max={20} {...register('login_max_lockouts')} /></Field>
        </div>
      </Section>

      <Section title="Discrétion" description="Ce que le site laisse voir aux robots qui cherchent des comptes ou des adresses email.">
        {(computed.ase_authors || computed.ase_email) && (
          <Notice>Admin and Site Enhancements s'en charge encore sur ce site ; ces réglages prendront le relais quand vous couperez la fonction dans ASE.</Notice>
        )}
        <SwitchRow
          label="Masquer l'identifiant des auteurs"
          description="Les pages d'auteur (/author/…) affichent un code à la place de l'identifiant de connexion, qui n'est plus visible nulle part sur le site."
          checked={!!watch('hide_author_slugs')}
          onChange={v => setValue('hide_author_slugs', v)}
        />
        <SwitchRow
          label="Protéger les adresses email"
          description={<>Une adresse placée avec le shortcode <code>[obfuscate email="contact@exemple.fr"]</code> reste lisible pour les visiteurs mais pas pour les robots. Ajoutez <code>link="yes"</code> pour qu'elle soit cliquable.</>}
          checked={!!watch('email_shortcode')}
          onChange={v => setValue('email_shortcode', v)}
        />
      </Section>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <IconExternalLink className="size-3.5" />
        Les agents connectés au site (WeRocket Agent) peuvent lire l'adresse et en générer une nouvelle : « werocket-tools/get-login-url » et « werocket-tools/regenerate-login-url ».
      </p>
    </form>
  )
}
