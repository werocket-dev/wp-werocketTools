import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import {
  IconAlertTriangle, IconBrandBing, IconBrandGoogle, IconCheck, IconCircleCheck, IconCopy,
  IconExternalLink, IconInfoCircle, IconLink, IconLoader2, IconRefresh, IconSettings, IconUnlink,
} from '@tabler/icons-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import { Spinner } from '../components/Spinner'
import { Field, Section } from '../components/form'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'

const FORM_ID = 'wr-form-seo'

// ── Données renvoyées par /seo/status (relais Werocket SEO Hub) ─────────────

interface Totals { clicks: number; impressions: number; ctr?: number; position?: number }
interface Day { date: string; clicks: number; impressions: number }
interface Row { key: string; clicks: number; impressions: number; position: number }
interface Sitemap { path: string; submitted: string; downloaded: string; pending: boolean; errors: number; warnings: number; discovered: number }
interface IndexItem { url: string; coverage: string; last_crawl: string; link: string; excluded: boolean }
interface Overview {
  site_url: string
  built_at: string
  google: { verified: boolean; period?: { start: string; end: string }; totals?: Totals; previous?: Totals; daily?: Day[]; queries?: Row[]; pages?: Row[]; sitemaps?: Sitemap[] }
  bing: { configured: boolean; verified: boolean; totals?: Totals; daily?: Day[]; queries?: { query: string; clicks: number; impressions: number }[] }
  index: { indexed: number; excluded: number; watch: number; checked_at: string; items: IndexItem[] }
  errors: string[]
}
interface Status {
  linked: boolean
  moved: boolean
  revoked: boolean
  site_url: string
  linked_url: string
  linked_at: string
  google_verified: boolean
  bing_verified: boolean
  sitemap: string
  hub_url: string
  can_link: boolean
  overview: Overview | null
  error: string | null
  errors?: string[]
}
interface Settings { sitemap: string; sitemap_auto?: string }

// ── Mise en forme ───────────────────────────────────────────────────────────

const nf = new Intl.NumberFormat('fr-FR')
const nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const date = (iso: string) => iso ? new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'
const shortDate = (iso: string) => iso ? new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : '—'

function ago(iso: string): string {
  if (!iso) return ''
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'à l\'instant'
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  return h < 48 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} jours`
}

function path(url: string, site: string): string {
  return url.startsWith(site) ? '/' + url.slice(site.length) : url
}

const searchConsoleUrl = (site: string) => `https://search.google.com/search-console?resource_id=${encodeURIComponent(site)}`

// ── Page ────────────────────────────────────────────────────────────────────

export function SeoSettings() {
  const [status, setStatus] = useState<Status | null>(null)
  const [linking, setLinking] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const callbackDone = useRef(false)

  const load = useCallback(async (fresh = false) => {
    try {
      setStatus(await api.get<Status>(`/seo/status${fresh ? '?fresh=1' : ''}`))
    } catch (e) {
      toast.error('Impossible de lire l\'état du référencement', { description: e instanceof Error ? e.message : undefined })
    }
  }, [])

  // Retour du relais après « Autoriser » : ?wrhub_code=…&wrhub_state=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('wrhub_code')
    const state = params.get('wrhub_state')
    if (!code || !state || callbackDone.current) {
      void load()
      return
    }
    callbackDone.current = true
    params.delete('wrhub_code')
    params.delete('wrhub_state')
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
    setLinking(true)
    api.post<Status>('/seo/callback', { code, state })
      .then(res => {
        setStatus(res)
        if (res.errors?.length) {
          toast.warning('Site relié, avec des points à reprendre', { description: res.errors.join(' · ') })
        } else {
          toast.success('Site relié à Google et Bing')
        }
        void load(true)
      })
      .catch(e => {
        toast.error('La liaison a échoué', { description: e instanceof Error ? e.message : undefined })
        void load()
      })
      .finally(() => setLinking(false))
  }, [load])

  async function connect() {
    setBusy('connect')
    try {
      const { url } = await api.post<{ url: string }>('/seo/connect', {})
      window.location.assign(url)
    } catch (e) {
      toast.error('Impossible de lancer la liaison', { description: e instanceof Error ? e.message : undefined })
      setBusy(null)
    }
  }

  async function action(name: string, run: () => Promise<void>) {
    setBusy(name)
    try { await run() } catch (e) {
      toast.error('L\'opération a échoué', { description: e instanceof Error ? e.message : undefined })
    } finally { setBusy(null) }
  }

  const verify = () => action('verify', async () => {
    const res = await api.post<Status>('/seo/verify', {})
    if (res.errors?.length) toast.warning('Validation incomplète', { description: res.errors.join(' · ') })
    else toast.success('Validation à jour')
    await load(true)
  })
  const resubmit = () => action('sitemap', async () => {
    const res = await api.post<{ ok: boolean; errors: string[] }>('/seo/sitemap', {})
    if (res.ok) toast.success('Sitemap renvoyé à Google et Bing')
    else toast.warning('Sitemap', { description: res.errors.join(' · ') })
    await load(true)
  })
  const refresh = () => action('refresh', () => load(true))
  const unlink = () => action('unlink', async () => {
    setStatus(await api.post<Status>('/seo/unlink', {}))
    toast.success('Site délié du relais Werocket')
  })

  if (linking) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <IconLoader2 size={20} className="animate-spin" />
        <span className="text-sm">Liaison avec Google et Bing en cours… (jusqu'à une minute)</span>
      </div>
    )
  }
  if (!status) return <Spinner />

  if (!status.linked || status.moved || status.revoked) {
    return (
      <div className="max-w-3xl space-y-4">
        {(status.moved || status.revoked) && (
          <div role="alert" className="flex gap-3 rounded-3xl bg-warning-muted p-4 text-sm text-warning">
            <IconAlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p>
              {status.moved
                ? <>Ce site a été relié à l'adresse <strong>{status.linked_url}</strong>. Il est maintenant à <strong>{status.site_url}</strong> : reliez-le à nouveau.</>
                : <>Le relais Werocket ne reconnaît plus ce site (accès coupé). Reliez-le à nouveau.</>}
            </p>
          </div>
        )}
        <ConnectCard https={status.can_link} busy={busy === 'connect'} onConnect={connect} relink={status.moved || status.revoked} />
        <RankMathNote />
      </div>
    )
  }

  const o = status.overview
  const site = status.site_url

  return (
    <div className="space-y-4">
      {status.error && (
        <div role="alert" className="flex gap-3 rounded-3xl bg-warning-muted p-4 text-sm text-warning">
          <IconAlertTriangle className="mt-0.5 size-5 shrink-0" />
          <p>Les données n'ont pas pu être lues : {status.error}</p>
        </div>
      )}
      <Tabs defaultValue="google">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="google"><IconBrandGoogle className="size-4" />Google</TabsTrigger>
            <TabsTrigger value="bing"><IconBrandBing className="size-4" />Bing</TabsTrigger>
            <TabsTrigger value="settings"><IconSettings className="size-4" />Réglages</TabsTrigger>
          </TabsList>
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            {o?.built_at && <span className="inline-flex items-center gap-1.5"><IconCircleCheck className="size-4" />Données mises à jour {ago(o.built_at)}</span>}
            <Button variant="ghost" size="sm" onClick={refresh} disabled={busy === 'refresh'}>
              <IconRefresh className={cn('size-4', busy === 'refresh' && 'animate-spin')} />Actualiser
            </Button>
          </div>
        </div>

        {/* ───── Google ───── */}
        <TabsContent value="google" className="mt-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-4">
              <Section
                title="Connexion à Google Search Console"
                description="Le site est relié au compte Google de Werocket. Rien n'est stocké sur ce site à part un jeton limité à ses propres données."
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex gap-2.5">
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', status.google_verified ? 'bg-primary' : 'bg-warning')} aria-hidden />
                    <div>
                      <p className="font-medium text-foreground">{status.google_verified ? 'Relié' : 'Relié, validation en attente'} · propriété {site}</p>
                      <p className="text-xs text-muted-foreground">Relié le {date(status.linked_at)}</p>
                    </div>
                  </div>
                  <Button variant="outline" asChild>
                    <a href={searchConsoleUrl(site)} target="_blank" rel="noopener noreferrer"><IconExternalLink className="size-4" />Ouvrir Search Console</a>
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Check ok={status.google_verified} label={status.google_verified ? 'Site validé' : 'Site pas encore validé'} />
                  <Check ok={!!o?.google.sitemaps?.some(s => s.downloaded)} label={o?.google.sitemaps?.some(s => s.downloaded) ? 'Sitemap lu par Google' : 'Sitemap pas encore lu'} />
                  <Check ok={status.bing_verified} label={status.bing_verified ? 'Bing relié' : 'Bing pas encore validé'} />
                </div>
                {!status.google_verified && (
                  <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-muted p-3 text-[13px] text-muted-foreground">
                    <p className="flex-1">Google n'a pas encore trouvé la balise de validation. Si le site utilise un cache de pages, videz-le puis réessayez.</p>
                    <Button size="sm" onClick={verify} disabled={busy === 'verify'}>
                      {busy === 'verify' ? <IconLoader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}Vérifier à nouveau
                    </Button>
                  </div>
                )}
                <LastStep site={site} />
              </Section>

              <Performance g={o?.google} />
              <IndexCard index={o?.index} site={site} />
            </div>

            <div className="min-w-0 space-y-4">
              <SitemapCard status={status} o={o} busy={busy === 'sitemap'} onResubmit={resubmit} />
              <Section title="Bing Webmaster Tools" description="Bing alimente aussi DuckDuckGo, Ecosia, Qwant et ChatGPT Search.">
                {o?.bing.totals ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Tile label="Clics" value={nf.format(o.bing.totals.clicks)} />
                    <Tile label="Impressions" value={nf.format(o.bing.totals.impressions)} />
                  </div>
                ) : (
                  <p className="text-[13px] text-muted-foreground">{status.bing_verified ? 'Pas encore de données Bing.' : 'Validation Bing en attente.'}</p>
                )}
                <Check ok={status.bing_verified} label={status.bing_verified ? 'Site validé et sitemap envoyé' : 'Site pas encore validé'} />
              </Section>
              <RankMathNote />
            </div>
          </div>
        </TabsContent>

        {/* ───── Bing ───── */}
        <TabsContent value="bing" className="mt-4">
          <BingTab o={o} verified={status.bing_verified} busy={busy === 'verify'} onVerify={verify} />
        </TabsContent>

        {/* ───── Réglages ───── */}
        <TabsContent value="settings" forceMount className="mt-4 data-[state=inactive]:hidden">
          <SettingsTab status={status} busy={busy === 'unlink'} onUnlink={unlink} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ── Morceaux ────────────────────────────────────────────────────────────────

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge variant="secondary" className={cn('h-6 gap-1 rounded-full px-2.5 text-xs font-medium', ok ? 'bg-primary-muted text-primary-strong' : 'bg-warning-muted text-warning')}>
      {ok ? <IconCheck className="size-3.5" /> : <IconInfoCircle className="size-3.5" />}{label}
    </Badge>
  )
}

function Tile({ label, value, delta, good }: { label: string; value: string; delta?: string; good?: boolean }) {
  return (
    <div className="rounded-2xl bg-muted px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-foreground tabular-nums">{value}</span>
        {delta && <span className={cn('text-xs font-medium tabular-nums', good ? 'text-primary-strong' : 'text-warning')}>{delta}</span>}
      </p>
    </div>
  )
}

function ConnectCard({ https, busy, onConnect, relink }: { https: boolean; busy: boolean; onConnect: () => void; relink: boolean }) {
  const steps: [string, string][] = [
    ['Validation du site', 'Le plugin ajoute la balise de vérification et prévient Google et Bing.'],
    ['Validation chez Google et Bing', 'Le compte Werocket devient propriétaire du site dans Search Console et dans Bing.'],
    ['Envoi du sitemap', 'Google et Bing reçoivent la liste des pages à indexer.'],
  ]
  return (
    <Section title="Relier ce site à Google et Bing" description="Un clic suffit : le plugin s'occupe de tout avec le compte Werocket.">
      <ol className="space-y-3">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-muted text-xs font-semibold text-primary-strong">{i + 1}</span>
            <div>
              <p className="text-sm font-medium text-foreground">{title}</p>
              <p className="text-xs text-muted-foreground">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onConnect} disabled={busy || !https}>
          {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconLink className="size-4" />}
          {relink ? 'Relier à nouveau' : 'Relier le site'}
        </Button>
        <p className="text-xs text-muted-foreground">
          {https
            ? 'Le site doit être en ligne à son adresse définitive. Vous devrez être connecté au relais Werocket.'
            : 'Le site doit être en https pour être relié.'}
        </p>
      </div>
    </Section>
  )
}

function LastStep({ site }: { site: string }) {
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <p className="text-[13px] text-muted-foreground">
        Pour voir ce site dans votre Search Console : ajoutez-le une fois avec le compte Werocket. Google le validera tout seul, sans code.
      </p>
      <div className="flex flex-wrap gap-2">
        <Input readOnly value={site} className="min-w-[220px] flex-1" onFocus={e => e.currentTarget.select()} />
        <Button variant="outline" onClick={async () => { if (await copyToClipboard(site)) toast.success('Adresse copiée'); else toast.error('Copie impossible') }}>
          <IconCopy className="size-4" />Copier
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Dans Search Console : « Ajouter une propriété » › « Préfixe de l'URL » › coller l'adresse › Continuer.</p>
    </div>
  )
}

function LineChart({ days, label }: { days: Day[]; label: string }) {
  if (days.length < 2) {
    return <p className="rounded-2xl bg-muted p-4 text-[13px] text-muted-foreground">Pas encore assez de données pour tracer la courbe.</p>
  }
  const max = Math.max(1, ...days.map(d => d.clicks))
  const w = 600, h = 110, pad = 6
  const pts = days.map((d, i) => `${(i / (days.length - 1)) * w},${h - pad - (d.clicks / max) * (h - 2 * pad)}`).join(' ')
  return (
    <div className="rounded-2xl p-3 ring-1 ring-border">
      <p className="text-xs text-muted-foreground">{label}</p>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="mt-1 h-28 w-full text-primary" role="img" aria-label={label}>
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>{shortDate(days[0].date)}</span><span>{shortDate(days[days.length - 1].date)}</span>
      </div>
    </div>
  )
}

function pct(cur: number, prev?: number): { delta?: string; good?: boolean } {
  if (prev === undefined || prev === 0) return {}
  const d = Math.round(((cur - prev) / prev) * 100)
  return { delta: `${d >= 0 ? '+' : ''}${d} %`, good: d >= 0 }
}

function Performance({ g }: { g?: Overview['google'] }) {
  const t = g?.totals
  const p = g?.previous
  return (
    <Section title="Performances sur Google" description="28 derniers jours, comparés aux 28 jours précédents. Google publie ses chiffres avec environ trois jours de retard.">
      {!g?.verified || !t ? (
        <p className="text-[13px] text-muted-foreground">Les chiffres apparaîtront une fois le site validé, puis après quelques jours de présence dans Google.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            <Tile label="Clics" value={nf.format(t.clicks)} {...pct(t.clicks, p?.clicks)} />
            <Tile label="Impressions" value={nf.format(t.impressions)} {...pct(t.impressions, p?.impressions)} />
            <Tile
              label="Taux de clic"
              value={`${nf1.format((t.ctr ?? 0) * 100)} %`}
              {...(p?.ctr !== undefined && p.impressions > 0 ? { delta: `${(t.ctr ?? 0) >= p.ctr ? '+' : ''}${nf1.format(((t.ctr ?? 0) - p.ctr) * 100)} pt`, good: (t.ctr ?? 0) >= p.ctr } : {})}
            />
            <Tile
              label="Position moyenne"
              value={t.position ? nf1.format(t.position) : '—'}
              {...(p?.position && t.position ? { delta: `${t.position <= p.position ? '−' : '+'}${nf1.format(Math.abs(t.position - p.position))}`, good: t.position <= p.position } : {})}
            />
          </div>
          <LineChart days={g.daily ?? []} label="Clics par jour" />
          <RowsTable rows={g.queries ?? []} head="Requête" empty="Aucune requête pour l'instant." />
        </>
      )}
    </Section>
  )
}

function RowsTable({ rows, head, empty }: { rows: { key: string; clicks: number; impressions: number; position?: number }[]; head: string; empty: string }) {
  if (!rows.length) return <p className="text-[13px] text-muted-foreground">{empty}</p>
  const withPos = rows.some(r => r.position !== undefined)
  return (
    <Table className="table-fixed text-[13px]">
      <TableHeader>
        <TableRow>
          <TableHead className="text-xs">{head}</TableHead>
          <TableHead className="w-20 text-right text-xs">Clics</TableHead>
          <TableHead className="w-28 text-right text-xs">Impressions</TableHead>
          {withPos && <TableHead className="w-20 text-right text-xs">Position</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(r => (
          <TableRow key={r.key}>
            <TableCell className="truncate text-foreground" title={r.key}>{r.key}</TableCell>
            <TableCell className="text-right tabular-nums">{nf.format(r.clicks)}</TableCell>
            <TableCell className="text-right tabular-nums">{nf.format(r.impressions)}</TableCell>
            {withPos && <TableCell className="text-right tabular-nums">{r.position ? nf1.format(r.position) : '—'}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function IndexCard({ index, site }: { index?: Overview['index']; site: string }) {
  const total = index ? index.indexed + index.watch + index.excluded : 0
  return (
    <Section title="Pages dans Google" description="État de chaque page du sitemap, tel que Google le voit. Vérifié automatiquement par petites séries, chaque jour.">
      {!index || total === 0 ? (
        <p className="text-[13px] text-muted-foreground">Pas encore vérifié : les premières pages le seront dans l'heure qui suit la validation.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary" className="h-6 rounded-full bg-primary-muted px-2.5 text-xs font-medium text-primary-strong">{index.indexed} page{index.indexed > 1 ? 's' : ''} indexée{index.indexed > 1 ? 's' : ''}</Badge>
            {index.watch > 0 && <Badge variant="secondary" className="h-6 rounded-full bg-warning-muted px-2.5 text-xs font-medium text-warning">{index.watch} à surveiller</Badge>}
            {index.excluded > 0 && <Badge variant="secondary" className="h-6 rounded-full px-2.5 text-xs font-medium">{index.excluded} exclue{index.excluded > 1 ? 's' : ''} volontairement</Badge>}
          </div>
          {index.items.length > 0 && (
            <ul className="divide-y divide-border">
              {index.items.map(item => (
                <li key={item.url} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-foreground">{path(item.url, site)}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.coverage || 'État inconnu'}{item.last_crawl && ` · dernière visite de Google le ${shortDate(item.last_crawl)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.excluded
                      ? <Badge variant="secondary" className="rounded-full text-xs">Normal</Badge>
                      : <>
                          <Badge variant="secondary" className="rounded-full bg-warning-muted text-xs text-warning">À surveiller</Badge>
                          {item.link && (
                            <Button variant="outline" size="sm" asChild>
                              <a href={item.link} target="_blank" rel="noopener noreferrer"><IconExternalLink className="size-4" />Demander l'indexation</a>
                            </Button>
                          )}
                        </>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            « Demander l'indexation » ouvre la page dans Search Console : Google ne permet pas de le faire depuis un autre outil.
            {index.checked_at && ` Dernière vérification ${ago(index.checked_at)}.`}
          </p>
        </>
      )}
    </Section>
  )
}

function SitemapCard({ status, o, busy, onResubmit }: { status: Status; o: Overview | null; busy: boolean; onResubmit: () => void }) {
  const sm = o?.google.sitemaps?.find(s => s.path.endsWith('/' + status.sitemap))
  return (
    <Section title="Sitemap">
      <p className="break-all text-sm font-medium text-foreground">/{status.sitemap}</p>
      <div className="space-y-0.5 text-xs text-muted-foreground">
        {sm ? (
          <>
            <p>Envoyé à Google le {date(sm.submitted)}</p>
            <p>{sm.downloaded ? `Lu par Google le ${date(sm.downloaded)}` : 'Pas encore lu par Google'}{sm.discovered > 0 && ` · ${nf.format(sm.discovered)} pages découvertes`}</p>
            {(sm.errors > 0 || sm.warnings > 0) && <p className="text-warning">{sm.errors} erreur(s), {sm.warnings} avertissement(s) : voir Search Console.</p>}
          </>
        ) : (
          <p>Pas encore envoyé à Google.</p>
        )}
      </div>
      <Button variant="outline" size="sm" onClick={onResubmit} disabled={busy}>
        {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}Renvoyer le sitemap
      </Button>
    </Section>
  )
}

function BingTab({ o, verified, busy, onVerify }: { o: Overview | null; verified: boolean; busy: boolean; onVerify: () => void }) {
  const b = o?.bing
  if (b && !b.configured) {
    return <Notice>Bing n'est pas encore configuré sur le relais Werocket.</Notice>
  }
  if (!verified) {
    return (
      <Section title="Bing Webmaster Tools" description="Bing alimente aussi DuckDuckGo, Ecosia, Qwant et ChatGPT Search.">
        <p className="text-[13px] text-muted-foreground">Bing n'a pas encore validé le site. La balise est en place ; si le site utilise un cache de pages, videz-le puis réessayez.</p>
        <Button size="sm" onClick={onVerify} disabled={busy}>
          {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconRefresh className="size-4" />}Vérifier à nouveau
        </Button>
      </Section>
    )
  }
  return (
    <div className="max-w-4xl space-y-4">
      <Section title="Performances sur Bing" description="28 derniers jours.">
        <div className="grid grid-cols-2 gap-2">
          <Tile label="Clics" value={nf.format(b?.totals?.clicks ?? 0)} />
          <Tile label="Impressions" value={nf.format(b?.totals?.impressions ?? 0)} />
        </div>
        <LineChart days={b?.daily ?? []} label="Clics par jour" />
        <RowsTable rows={(b?.queries ?? []).map(q => ({ key: q.query, clicks: q.clicks, impressions: q.impressions }))} head="Requête" empty="Aucune requête pour l'instant." />
      </Section>
      <Button variant="outline" asChild>
        <a href="https://www.bing.com/webmasters/" target="_blank" rel="noopener noreferrer"><IconExternalLink className="size-4" />Ouvrir Bing Webmaster Tools</a>
      </Button>
    </div>
  )
}

function SettingsTab({ status, busy, onUnlink }: { status: Status; busy: boolean; onUnlink: () => void }) {
  const [loading, setLoading] = useState(true)
  const [auto, setAuto] = useState('')
  const [confirm, setConfirm] = useState(false)
  const { register, handleSubmit, reset, watch } = useForm<Settings>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const apply = useCallback((s: Settings) => {
    reset({ sitemap: s.sitemap })
    setAuto(s.sitemap_auto ?? '')
    markClean()
  }, [reset, markClean])

  useEffect(() => {
    api.get<{ settings: Settings }>('/settings/seo')
      .then(r => apply(r.settings))
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
  }, [apply])

  async function onSubmit(data: Settings) {
    await runSave(async () => {
      const res = await api.put<{ settings: Settings }>('/settings/seo', { settings: { sitemap: data.sitemap } })
      apply(res.settings)
    }, 'Réglages du référencement enregistrés')
  }

  if (loading) return <Spinner />

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="max-w-3xl space-y-4">
      <Section title="Sitemap" description="Laissez vide pour le détecter automatiquement (Rank Math, Yoast ou WordPress).">
        <Field label="Chemin du sitemap" hint={`Détecté : /${auto}. Après un changement, cliquez sur « Renvoyer le sitemap » dans l'onglet Google.`}>
          <Input {...register('sitemap')} placeholder={auto} />
        </Field>
      </Section>
      <Section title="Liaison" description="Le relais Werocket garde les accès Google et Bing de l'agence ; ce site n'a qu'un jeton limité à ses propres données.">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-muted-foreground">Adresse reliée</dt><dd className="break-all text-foreground">{status.linked_url}</dd>
          <dt className="text-muted-foreground">Reliée le</dt><dd className="text-foreground">{date(status.linked_at)}</dd>
          <dt className="text-muted-foreground">Relais</dt><dd className="break-all text-foreground">{status.hub_url}</dd>
        </dl>
        <Button type="button" variant="outline" onClick={() => setConfirm(true)} disabled={busy}>
          <IconUnlink className="size-4" />Délier le site
        </Button>
      </Section>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Délier le site ?</DialogTitle>
            <DialogDescription>
              Le site ne recevra plus ses statistiques et les balises de validation seront retirées : Google et Bing finiront par retirer la validation. La propriété reste dans le compte Werocket ; vous pourrez relier le site à nouveau.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(false)}>Annuler</Button>
            <Button type="button" variant="destructive" onClick={() => { setConfirm(false); onUnlink() }}>
              <IconUnlink className="size-4" />Délier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  )
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">
      <IconInfoCircle className="mt-0.5 size-[18px] shrink-0" />
      <p>{children}</p>
    </div>
  )
}

function RankMathNote() {
  return (
    <Card size="sm" className="bg-muted shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold"><IconInfoCircle className="size-4" />Remplace la connexion de Rank Math</CardTitle>
        <CardDescription className="text-xs">
          Rank Math garde les titres, descriptions, données structurées et le sitemap. Seule sa connexion à Google n'est plus utilisée : plus besoin de compte Rank Math.
        </CardDescription>
      </CardHeader>
    </Card>
  )
}

