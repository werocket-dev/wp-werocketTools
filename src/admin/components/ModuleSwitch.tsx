import { useId, useState } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import type { Module } from '@/lib/types'

/** Active ou désactive un module (même appel et mêmes messages partout). */
export function useModuleToggle(module: Module, onToggle: (id: string, active: boolean) => void) {
  const [pending, setPending] = useState(false)

  async function toggle(active: boolean) {
    setPending(true)
    try {
      await api.post(`/modules/${module.id}/toggle`, { active })
      onToggle(module.id, active)
      toast.success(active ? `${module.name} est activé` : `${module.name} est désactivé`)
    } catch (e) {
      toast.error(`Impossible de ${active ? 'activer' : 'désactiver'} ${module.name}`, {
        description: e instanceof Error ? e.message : undefined,
      })
    } finally {
      setPending(false)
    }
  }

  return { pending, toggle }
}

/** Interrupteur « Module actif » avec son libellé, pour l'en-tête des pages de module. */
export function ModuleSwitch({ module, onToggle }: {
  module: Module
  onToggle: (id: string, active: boolean) => void
}) {
  const id = useId()
  const { pending, toggle } = useModuleToggle(module, onToggle)

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-1.5">
      <label htmlFor={id} className="cursor-pointer text-[13px] font-medium text-foreground">
        {module.active ? 'Module actif' : 'Module inactif'}
      </label>
      <Switch id={id} checked={module.active} onCheckedChange={toggle} disabled={pending} />
    </div>
  )
}
