import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { IconInfoCircle } from '@tabler/icons-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Spinner } from '../components/Spinner'
import { Section, SwitchRow } from '../components/form'
import { useDirtyTracker, useRegisterSaveForm } from '../context/SaveContext'

const FORM_ID = 'wr-form-content'

interface FormValues {
  duplication_enabled: boolean
  order_enabled: boolean
  order_post_types: string[]
}
interface Computed {
  available_post_types: { name: string; label: string }[]
  ase_duplication: boolean
  ase_order: boolean
}
type Settings = FormValues & Computed

function AseNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl bg-muted px-4 py-3 text-[13px] text-muted-foreground">
      <IconInfoCircle className="mt-0.5 size-[18px] shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export function ContentSettings() {
  const [loading, setLoading] = useState(true)
  const [computed, setComputed] = useState<Computed | null>(null)
  const { handleSubmit, reset, watch, setValue } = useForm<FormValues>()
  const { dirty, markClean } = useDirtyTracker(watch())
  const { runSave } = useRegisterSaveForm(FORM_ID, dirty)

  const apply = useCallback((s: Settings) => {
    const { available_post_types, ase_duplication, ase_order, ...values } = s
    reset(values)
    setComputed({ available_post_types, ase_duplication, ase_order })
    markClean()
  }, [reset, markClean])

  useEffect(() => {
    api.get<{ settings: Settings }>('/settings/content')
      .then(r => apply(r.settings))
      .catch(e => toast.error('Impossible de charger les réglages', { description: e instanceof Error ? e.message : undefined }))
      .finally(() => setLoading(false))
  }, [apply])

  async function onSubmit(data: FormValues) {
    await runSave(async () => {
      const res = await api.put<{ settings: Settings }>('/settings/content', { settings: data })
      apply(res.settings)
    }, 'Réglages des contenus enregistrés')
  }

  if (loading || !computed) return <Spinner />

  const order = watch('order_enabled')
  const types = watch('order_post_types') ?? []

  function toggleType(name: string, on: boolean) {
    setValue('order_post_types', on ? [...types, name] : types.filter(t => t !== name))
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="max-w-3xl space-y-4">
      <Section title="Dupliquer" description="Un lien « Dupliquer » sous chaque page, article ou contenu, et dans la barre d'admin. La copie est créée en brouillon, avec sa mise en page Breakdance.">
        {computed.ase_duplication && (
          <AseNotice>Admin and Site Enhancements gère encore la duplication sur ce site : ce réglage prendra le relais quand vous la couperez dans ASE.</AseNotice>
        )}
        <SwitchRow
          label="Permettre de dupliquer les contenus"
          description="Réservé aux administrateurs et aux éditeurs."
          checked={!!watch('duplication_enabled')}
          onChange={v => setValue('duplication_enabled', v)}
        />
      </Section>

      <Section title="Ordre des pages" description="Un menu « Ordre » sous chaque type choisi : on range les éléments par glisser-déposer. Les listes de l'admin et les menus automatiques suivent cet ordre.">
        {computed.ase_order && (
          <AseNotice>Admin and Site Enhancements gère encore l'ordre des contenus sur ce site : ces réglages prendront le relais quand vous couperez la fonction dans ASE.</AseNotice>
        )}
        <SwitchRow
          label="Ranger par glisser-déposer"
          checked={!!order}
          onChange={v => setValue('order_enabled', v)}
        />
        <fieldset className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', !order && 'pointer-events-none opacity-50')}>
          <legend className="mb-2 text-sm font-medium text-foreground">Types de contenu concernés</legend>
          {computed.available_post_types.map(t => (
            <div key={t.name} className="flex items-center gap-2">
              <Checkbox id={`wr-order-${t.name}`} checked={types.includes(t.name)} onCheckedChange={c => toggleType(t.name, c === true)} />
              <Label htmlFor={`wr-order-${t.name}`} className="font-normal">{t.label}</Label>
            </div>
          ))}
        </fieldset>
      </Section>
    </form>
  )
}
