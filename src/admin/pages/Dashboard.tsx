import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  IconAlertTriangle, IconArrowRight, IconCopy, IconEye, IconLoader2, IconRefresh, IconSettings,
} from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/clipboard'
import { MODULE_GROUPS, getModuleCategory, type ModuleCategory } from '@/lib/modules'
import { ModuleIcon } from '@/lib/module-icons'
import type { DashboardAlert, DashboardStatus, Module } from '@/lib/types'
import { StatusBadge } from '../components/StatusBadge'
import { useModuleToggle } from '../components/ModuleSwitch'

type Filter = 'all' | ModuleCategory

interface Props {
  modules: Module[]
  onToggle: (id: string, active: boolean) => void
  onNavigate: (tab: string, section?: string) => void
}

export function Dashboard({ modules, onToggle, onNavigate }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [status, setStatus] = useState<DashboardStatus | null>(null)
  const [busyFix, setBusyFix] = useState<string | null>(null)

  const loadStatus = useCallback(() => {
    api.get<DashboardStatus>('/dashboard')
      .then(setStatus)
      // Non bloquant : sans état serveur, les alertes sont masquées et la
      // gestion des modules reste utilisable.
      .catch(e => console.error('[WeRocketTools] /dashboard', e))
  }, [])

  useEffect(loadStatus, [loadStatus])

  // Activer/désactiver un module change les alertes.
  function handleToggle(id: string, active: boolean) {
    onToggle(id, active)
    loadStatus()
  }

  async function runAlertAction(alert: DashboardAlert) {
    if (alert.fix) {
      setBusyFix(alert.id)
      try {
        setStatus(await api.post<DashboardStatus>('/site/fix', { fix: alert.fix }))
        if (alert.fix === 'regenerate_login_url') {
          toast.success('Nouvelle adresse de connexion créée', { description: 'Notez-la : elle s\'affiche dans Sécurité.' })
          onNavigate('security')
          return
        }
        toast.success('C\'est corrigé')
      } catch (e) {
        toast.error('La correction n\'a pas pu être appliquée', { description: e instanceof Error ? e.message : undefined })
      } finally {
        setBusyFix(null)
      }
      return
    }
    if (alert.url) {
      window.location.href = alert.url
      return
    }
    onNavigate(alert.module, alert.section || undefined)
  }

  const alerts = status?.alerts ?? []
  const blocking = alerts.filter(a => a.severity === 'blocking')
  const siteTodos = alerts.filter(a => a.severity === 'todo' && a.module === '')
  const counts = MODULE_GROUPS.map(g => ({ ...g, count: modules.filter(m => getModuleCategory(m.id) === g.id).length }))
  const visible = modules.filter(m => filter === 'all' || getModuleCategory(m.id) === filter)
  const previewAlert = blocking.find(a => a.fix === 'regenerate_preview_link')

  return (
    <div className="flex flex-col gap-6 px-4 pt-7 pb-12 sm:px-8">
      {blocking.length > 0 && (
        <BlockingBand alerts={blocking} busyFix={busyFix} onAction={runAlertAction} />
      )}

      {status?.preview && (
        <PreviewLinkCard
          url={status.preview.url}
          inherited={status.preview.inherited}
          weak={status.preview.weak}
          busy={busyFix === previewAlert?.id || busyFix === 'preview'}
          onRegenerate={() => runAlertAction(previewAlert ?? {
            id: 'preview', module: '', title: '', hint: '', action: '', section: '',
            severity: 'todo', url: '', fix: 'regenerate_preview_link',
          })}
        />
      )}

      {siteTodos.length > 0 && <SiteTodos alerts={siteTodos} onAction={runAlertAction} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Modules</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Activez uniquement ce dont le site a besoin.</p>
        </div>
        <Tabs value={filter} onValueChange={v => setFilter(v as Filter)}>
          <TabsList aria-label="Filtrer les modules">
            <TabsTrigger value="all">Tous · {modules.length}</TabsTrigger>
            {counts.filter(g => g.count > 0).map(g => (
              <TabsTrigger key={g.id} value={g.id}>{g.label} · {g.count}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {modules.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">Aucun module disponible.</CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map(module => (
            <ModuleCard
              key={module.id}
              module={module}
              todos={alerts.filter(a => a.module === module.id && a.severity === 'todo')}
              onToggle={handleToggle}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Bandeau rouge : ce qui bloque la mise en ligne, chaque problème avec son bouton. */
function BlockingBand({ alerts, busyFix, onAction }: {
  alerts: DashboardAlert[]
  busyFix: string | null
  onAction: (alert: DashboardAlert) => void
}) {
  const n = alerts.length
  return (
    <section
      role="alert"
      aria-label="Problèmes à corriger avant la mise en ligne"
      className="rounded-3xl bg-destructive p-5 text-background sm:p-6"
    >
      <div className="flex items-center gap-2.5">
        <IconAlertTriangle className="size-5 shrink-0" />
        <h2 className="text-base font-semibold">
          {n} problème{n > 1 ? 's' : ''} à corriger avant la mise en ligne
        </h2>
      </div>
      <ul className="mt-4 divide-y divide-background/20">
        {alerts.map(alert => (
          <li key={alert.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-sm font-semibold">{alert.title}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-background/85">{alert.hint}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyFix === alert.id}
              onClick={() => onAction(alert)}
              className="shrink-0 border-transparent bg-background text-foreground hover:bg-background/90"
            >
              {busyFix === alert.id ? <IconLoader2 className="size-3.5 animate-spin" /> : null}
              {alert.action}
              {!alert.fix && <IconArrowRight className="size-3.5" />}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Lien secret à envoyer au client pendant la maquette (mode maintenance Breakdance). */
function PreviewLinkCard({ url, inherited, weak, busy, onRegenerate }: {
  url: string
  inherited: boolean
  weak: boolean
  busy: boolean
  onRegenerate: () => void
}) {
  async function copy() {
    if (await copyToClipboard(url)) toast.success('Lien copié : vous pouvez l\'envoyer au client')
    else toast.error('Copie impossible : sélectionnez le lien et copiez-le à la main')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-semibold">
          <IconEye className="size-4.5 text-primary" />
          Lien d'aperçu client
        </CardTitle>
        <CardDescription>
          Le site est en maintenance : les visiteurs et Google voient la page « En construction ».
          Avec ce lien, le client voit sa maquette sans compte ni mot de passe. Il cesse de servir à la mise en ligne.
        </CardDescription>
        <CardAction>
          {inherited
            ? <StatusBadge tone="warning">Lien du site modèle</StatusBadge>
            : weak
              ? <StatusBadge tone="warning">Facile à deviner</StatusBadge>
              : <StatusBadge>Propre à ce site</StatusBadge>}
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-xl bg-muted px-3 py-2 font-mono text-xs text-foreground">{url}</code>
          <Button type="button" variant="outline" size="sm" onClick={copy}>
            <IconCopy className="size-3.5" />
            Copier
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onRegenerate} disabled={busy}>
            {busy ? <IconLoader2 className="size-3.5 animate-spin" /> : <IconRefresh className="size-3.5" />}
            Générer un nouveau lien
          </Button>
        </div>
        {!inherited && !weak && (
          <p className="mt-2 text-xs text-muted-foreground">
            Un nouveau lien rend l'ancien inutilisable : le client devra recevoir le nouveau.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/** Points à faire au niveau du site (hors modules), non bloquants. */
function SiteTodos({ alerts, onAction }: { alerts: DashboardAlert[]; onAction: (alert: DashboardAlert) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">À faire sur le site</CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {alerts.map(alert => (
          <div key={alert.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-sm font-medium text-foreground">{alert.title}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{alert.hint}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => onAction(alert)}>
              {alert.action}
              <IconArrowRight className="size-3.5" />
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/** Carte de module : interrupteur, description, points à vérifier, Configurer. */
function ModuleCard({ module, todos, onToggle, onNavigate }: {
  module: Module
  todos: DashboardAlert[]
  onToggle: (id: string, active: boolean) => void
  onNavigate: (tab: string, section?: string) => void
}) {
  const { pending, toggle } = useModuleToggle(module, onToggle)

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex size-10 items-center justify-center rounded-xl bg-primary-muted text-primary">
          <ModuleIcon id={module.id} className="size-5" />
        </div>
        <CardAction>
          <Switch
            checked={module.active}
            onCheckedChange={toggle}
            disabled={pending}
            aria-label={`${module.active ? 'Désactiver' : 'Activer'} ${module.name}`}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[15px] font-semibold text-foreground">{module.name}</h3>
          {!module.active && <StatusBadge tone="neutral">Inactif</StatusBadge>}
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">{module.description}</p>
        {module.active && todos.map(todo => (
          <button
            key={todo.id}
            type="button"
            onClick={() => todo.url ? (window.location.href = todo.url) : onNavigate(todo.module, todo.section || undefined)}
            className="flex w-full items-start gap-2 rounded-xl bg-warning-muted px-3 py-2 text-left text-xs font-medium text-warning transition-opacity hover:opacity-85"
          >
            <IconAlertTriangle className="mt-px size-3.5 shrink-0" />
            {todo.title}
          </button>
        ))}
      </CardContent>
      <CardFooter>
        <Button type="button" variant="outline" size="sm" onClick={() => onNavigate(module.id)}>
          <IconSettings className="size-3.5" />
          Configurer
        </Button>
      </CardFooter>
    </Card>
  )
}
