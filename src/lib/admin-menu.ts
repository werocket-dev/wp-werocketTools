/** Menu de WordPress : liste transmise par PHP et aperçu en direct dans la vraie barre de gauche. */

export interface MenuEntry {
  type: 'item' | 'separator'
  slug: string
  /** Nom choisi ; vide = nom d'origine. */
  title: string
  hidden: boolean
}

export interface OriginalMenu {
  type: 'item' | 'separator'
  slug: string
  name: string
  dom_id: string
  /** Classe Dashicons, adresse d'image ou vide. */
  icon: string
}

declare global {
  interface Window { werocketAdminMenu?: OriginalMenu[] }
}

/** Page qui permet de tout rétablir : jamais cachable. */
export const OWN_SLUG = 'werocket-tools'

export function originalMenu(): OriginalMenu[] {
  return Array.isArray(window.werocketAdminMenu) ? window.werocketAdminMenu : []
}

export function defaultEntries(original: OriginalMenu[]): MenuEntry[] {
  return original.map(o => ({ type: o.type, slug: o.slug, title: '', hidden: false }))
}

/** Réglages enregistrés, complétés à la fin par les menus apparus depuis. */
export function mergeEntries(saved: MenuEntry[], original: OriginalMenu[]): MenuEntry[] {
  if (!saved.length) return defaultEntries(original)
  const known = new Set(saved.map(e => e.slug))
  const added = original.filter(o => o.type === 'item' && !known.has(o.slug))
  return [...saved, ...added.map(o => ({ type: 'item' as const, slug: o.slug, title: '', hidden: false }))]
}

/** Range la barre de gauche comme `entries`, sans rien enregistrer. */
export function previewMenu(entries: MenuEntry[], original: OriginalMenu[], showHidden: boolean) {
  const list = document.getElementById('adminmenu')
  if (!list || !original.length) return
  const byslug = new Map(original.filter(o => o.type === 'item').map(o => [o.slug, o]))
  const collapse = document.getElementById('collapse-menu')
  list.querySelectorAll(':scope > li.wp-menu-separator').forEach(li => li.remove())

  // Un séparateur n'est posé qu'entre deux menus visibles, comme le fait WordPress.
  let pending = false
  let started = false
  for (const entry of entries) {
    if (entry.type === 'separator') {
      pending = started
      continue
    }
    const source = byslug.get(entry.slug)
    const li = source?.dom_id ? document.getElementById(source.dom_id) : null
    if (!source || !li || li.parentElement !== list) continue
    const visible = !entry.hidden || showHidden
    li.style.display = visible ? '' : 'none'
    const label = li.querySelector('.wp-menu-name')?.firstChild
    if (label?.nodeType === Node.TEXT_NODE) {
      label.textContent = (entry.title || source.name) + (label.nextSibling ? ' ' : '')
    }
    if (visible && pending) {
      const separator = document.createElement('li')
      separator.className = 'wp-not-current-submenu wp-menu-separator'
      separator.setAttribute('aria-hidden', 'true')
      separator.innerHTML = '<div class="separator"></div>'
      list.insertBefore(separator, collapse)
      pending = false
    }
    list.insertBefore(li, collapse)
    if (visible) started = true
  }
}
