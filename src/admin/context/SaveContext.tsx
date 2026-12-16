import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

interface SaveContextValue {
  formId: string | null
  saving: boolean
  isDirty: boolean
  lastSavedAt: Date | null
  registerForm: (id: string) => void
  unregisterForm: (id: string) => void
  setSaving: (b: boolean) => void
  setDirty: (b: boolean) => void
  markSaved: () => void
  /**
   * Exécute `action` tout de suite s'il n'y a rien à perdre ; sinon demande
   * d'abord confirmation (modifications non enregistrées).
   */
  confirmLeave: (action: () => void) => void
}

const SaveContext = createContext<SaveContextValue | null>(null)

export function SaveProvider({ children }: { children: ReactNode }) {
  const [formId, setFormId] = useState<string | null>(null)
  const [saving, setSavingState] = useState(false)
  const [isDirty, setDirtyState] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)

  const registerForm = useCallback((id: string) => {
    setFormId(id)
    setSavingState(false)
    setDirtyState(false)
    setLastSavedAt(null)
  }, [])

  const unregisterForm = useCallback((id: string) => {
    setFormId(prev => (prev === id ? null : prev))
    setDirtyState(false)
  }, [])

  const setSaving = useCallback((b: boolean) => setSavingState(b), [])
  const setDirty = useCallback((b: boolean) => setDirtyState(b), [])
  const markSaved = useCallback(() => setLastSavedAt(new Date()), [])

  // Lu par les écouteurs globaux sans les réabonner à chaque frappe.
  const state = useRef({ formId, isDirty, saving })
  state.current = { formId, isDirty, saving }

  const confirmLeave = useCallback((action: () => void) => {
    if (!state.current.isDirty) {
      action()
      return
    }
    setPendingLeave(() => action)
  }, [])

  // Alerte du navigateur avant de fermer l'onglet ou de quitter l'admin du plugin.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!state.current.isDirty) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  // Ctrl+S / Cmd+S : enregistre la page ouverte au lieu d'ouvrir « Enregistrer sous ».
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 's') return
      const { formId: id, saving: busy } = state.current
      if (!id) return
      e.preventDefault()
      if (busy) return
      const form = document.getElementById(id)
      if (form instanceof HTMLFormElement) form.requestSubmit()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  function leaveAnyway() {
    const action = pendingLeave
    setPendingLeave(null)
    setDirtyState(false)
    action?.()
  }

  return (
    <SaveContext.Provider value={{
      formId, saving, isDirty, lastSavedAt,
      registerForm, unregisterForm, setSaving, setDirty, markSaved, confirmLeave,
    }}>
      {children}
      <Dialog open={pendingLeave !== null} onOpenChange={open => { if (!open) setPendingLeave(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Quitter sans enregistrer ?</DialogTitle>
            <DialogDescription>
              Vos modifications sur cette page n'ont pas été enregistrées. Si vous la quittez, elles seront perdues.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingLeave(null)}>Rester sur la page</Button>
            <Button variant="destructive" onClick={leaveAnyway}>Quitter sans enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SaveContext.Provider>
  )
}

export function useSaveContext(): SaveContextValue {
  const ctx = useContext(SaveContext)
  if (!ctx) {
    throw new Error('useSaveContext doit être utilisé à l\'intérieur d\'un <SaveProvider>')
  }
  return ctx
}

/**
 * À monter dans chaque page de réglages. Déclare le formulaire de la page
 * (bouton Enregistrer de l'en-tête, Ctrl/Cmd+S), synchronise l'état « modifié »
 * et fournit `runSave`, qui enchaîne indicateur, message et date d'enregistrement
 * de la même façon sur toutes les pages.
 */
export function useRegisterSaveForm(formId: string, dirty: boolean): {
  saving: boolean
  runSave: (save: () => Promise<void>, successMessage?: string) => Promise<boolean>
} {
  const { registerForm, unregisterForm, saving, setSaving, setDirty, markSaved } = useSaveContext()

  useEffect(() => {
    registerForm(formId)
    return () => unregisterForm(formId)
  }, [formId, registerForm, unregisterForm])

  useEffect(() => {
    setDirty(dirty)
  }, [dirty, setDirty])

  const runSave = useCallback(async (save: () => Promise<void>, successMessage = 'Réglages enregistrés') => {
    setSaving(true)
    try {
      await save()
      markSaved()
      toast.success(successMessage)
      return true
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e)
      toast.error('Les réglages n\'ont pas été enregistrés', { description: reason })
      return false
    } finally {
      setSaving(false)
    }
  }, [setSaving, markSaved])

  return { saving, runSave }
}

/** Forme comparable d'une valeur : '' / null / undefined se valent, nombres et textes aussi. */
function normalize(value: unknown): unknown {
  if (value === null || value === undefined || value === '') return undefined
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(normalize)
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as object).sort()) {
      const v = normalize((value as Record<string, unknown>)[key])
      if (v !== undefined) out[key] = v
    }
    return out
  }
  return value
}

/**
 * Détecte les modifications d'une page en comparant ses valeurs courantes à
 * celles du dernier chargement ou enregistrement. Fonctionne quelle que soit
 * la façon dont la page tient son état (react-hook-form, useState…).
 * Appeler `markClean()` après le chargement et après chaque enregistrement réussi :
 * la référence est prise au rendu suivant, une fois les nouvelles valeurs en place.
 */
export function useDirtyTracker(current: unknown): { dirty: boolean; markClean: () => void } {
  const snapshot = JSON.stringify(normalize(current))
  const [baseline, setBaseline] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (pending) {
      setBaseline(snapshot)
      setPending(false)
    }
  }, [pending, snapshot])

  const markClean = useCallback(() => setPending(true), [])

  return { dirty: baseline !== null && !pending && baseline !== snapshot, markClean }
}
