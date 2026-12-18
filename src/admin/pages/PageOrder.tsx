import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { IconArrowDown, IconArrowUp, IconExternalLink, IconGripVertical, IconPencil } from '@tabler/icons-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Spinner } from '../components/Spinner'

interface Item {
  id: number
  parent: number
  title: string
  status: string
  edit: string
  view: string
}

interface Drag { id: number; parent: number }
interface Target { id: number; after: boolean }

export function PageOrder({ postType, label }: { postType: string; label: string }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [saving, setSaving] = useState(false)
  const drag = useRef<Drag | null>(null)
  const [target, setTarget] = useState<Target | null>(null)

  useEffect(() => {
    api.get<{ items: Item[] }>(`/content/order?post_type=${encodeURIComponent(postType)}`)
      .then(r => setItems(r.items))
      .catch(e => toast.error('Impossible de charger la liste', { description: e instanceof Error ? e.message : undefined }))
  }, [postType])

  if (!items) return <Spinner />

  const ids = new Set(items.map(i => i.id))
  // Un parent absent de la liste (corbeille…) : l'élément est rangé au premier niveau.
  const parentOf = (i: Item) => (ids.has(i.parent) ? i.parent : 0)
  const children = (parent: number) => items.filter(i => parentOf(i) === parent)

  async function move(parent: number, from: number, to: number) {
    if (!items || from === to) return
    const siblings = children(parent)
    const order = siblings.map(s => s.id)
    const [moved] = order.splice(from, 1)
    order.splice(to, 0, moved)
    const rank = new Map(order.map((id, i) => [id, i]))
    const previous = items
    // Les frères gardent leurs places dans le tableau global, dans le nouvel ordre.
    const slots = items.map((it, idx) => (parentOf(it) === parent ? idx : -1)).filter(i => i >= 0)
    const next = [...items]
    const sorted = [...siblings].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
    slots.forEach((slot, i) => { next[slot] = sorted[i] })
    setItems(next)
    setSaving(true)
    try {
      await api.post('/content/order', { post_type: postType, parent: parent || 0, ids: order })
      toast.success('Ordre enregistré')
    } catch (e) {
      setItems(previous)
      toast.error('L\'ordre n\'a pas pu être enregistré', { description: e instanceof Error ? e.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  function drop(parent: number) {
    const d = drag.current
    if (!d || !target || d.parent !== parent) return
    const list = children(parent).map(i => i.id)
    const from = list.indexOf(d.id)
    let to = list.indexOf(target.id) + (target.after ? 1 : 0)
    if (from < to) to -= 1
    void move(parent, from, to)
  }

  function renderLevel(parent: number, depth: number) {
    const list = children(parent)
    if (!list.length) return null
    return (
      <ul className={cn('space-y-2', depth > 0 && 'mt-2 border-l border-border pl-4 sm:pl-6')}>
        {list.map((item, index) => {
          const isTarget = target?.id === item.id && drag.current?.parent === parent && drag.current.id !== item.id
          return (
            <li key={item.id}>
              <div
                draggable={!saving}
                onDragStart={e => { e.stopPropagation(); drag.current = { id: item.id, parent }; e.dataTransfer.effectAllowed = 'move' }}
                onDragEnd={() => { drag.current = null; setTarget(null) }}
                onDragOver={e => {
                  if (drag.current?.parent !== parent) return
                  e.preventDefault(); e.stopPropagation()
                  const box = e.currentTarget.getBoundingClientRect()
                  const after = e.clientY > box.top + box.height / 2
                  if (target?.id !== item.id || target.after !== after) setTarget({ id: item.id, after })
                }}
                onDrop={e => { e.preventDefault(); e.stopPropagation(); drop(parent); drag.current = null; setTarget(null) }}
                className={cn(
                  'flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2 transition-shadow',
                  !saving && 'cursor-grab active:cursor-grabbing',
                  isTarget && (target!.after ? 'shadow-[0_2px_0_0_var(--primary)]' : 'shadow-[0_-2px_0_0_var(--primary)]'),
                )}
              >
                <IconGripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{item.title}</span>
                {item.status && <Badge variant="secondary">{item.status}</Badge>}
                <div className="flex shrink-0 items-center gap-1">
                  <Button type="button" variant="ghost" size="icon-sm" disabled={saving || index === 0} onClick={() => move(parent, index, index - 1)} aria-label={`Monter « ${item.title} »`}>
                    <IconArrowUp className="size-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={saving || index === list.length - 1} onClick={() => move(parent, index, index + 1)} aria-label={`Descendre « ${item.title} »`}>
                    <IconArrowDown className="size-4" />
                  </Button>
                  <Button asChild variant="ghost" size="icon-sm"><a href={item.edit} aria-label={`Modifier « ${item.title} »`}><IconPencil className="size-4" /></a></Button>
                  {item.view && <Button asChild variant="ghost" size="icon-sm"><a href={item.view} target="_blank" rel="noreferrer" aria-label={`Voir « ${item.title} »`}><IconExternalLink className="size-4" /></a></Button>}
                </div>
              </div>
              {renderLevel(item.id, depth + 1)}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="max-w-3xl p-4 sm:p-8">
      <Card>
        <CardHeader>
          <CardTitle>Ordre · {label}</CardTitle>
          <CardDescription>
            Faites glisser les éléments pour les ranger, ou utilisez les flèches. Chaque niveau se range séparément ; l'ordre est enregistré aussitôt.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {items.length ? renderLevel(0, 0) : <p className="text-sm text-muted-foreground">Aucun élément à ranger.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
