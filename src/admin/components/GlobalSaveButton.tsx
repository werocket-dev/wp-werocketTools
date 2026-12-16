import { Button } from '@/components/ui/button'
import { IconDeviceFloppy, IconLoader2, IconCircleFilled } from '@tabler/icons-react'
import { useSaveContext } from '../context/SaveContext'
import { cn } from '@/lib/utils'

/** Bouton Enregistrer de l'en-tête + état de la page (non enregistrée / enregistrée à…). */
export function GlobalSaveButton() {
  const { formId, saving, isDirty, lastSavedAt } = useSaveContext()

  if (!formId) return null

  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘S' : 'Ctrl+S'

  return (
    <div className="flex items-center gap-3">
      {isDirty && !saving && (
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-warning">
          <IconCircleFilled className="size-2 animate-pulse" />
          Modifications non enregistrées
        </span>
      )}
      {!isDirty && lastSavedAt && (
        <span className="text-[13px] text-muted-foreground">
          Enregistré à {lastSavedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </span>
      )}
      <Button
        type="submit"
        form={formId}
        disabled={saving}
        title={`Enregistrer (${shortcut})`}
        className={cn(
          'h-9 gap-2 rounded-lg px-3.5 text-[13px] transition-all',
          isDirty && !saving && 'ring-2 ring-warning/30 ring-offset-2 ring-offset-background',
        )}
      >
        {saving
          ? <IconLoader2 className="size-4 animate-spin" />
          : <IconDeviceFloppy className="size-4" />}
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </Button>
    </div>
  )
}
