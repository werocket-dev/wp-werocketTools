export type ModuleCategory = 'wordpress' | 'woocommerce'

export const MODULE_CATEGORIES: Record<string, ModuleCategory> = {
  cookies: 'wordpress',
  google_reviews: 'wordpress',
  company_info: 'wordpress',
  login_page: 'wordpress',
  security: 'wordpress',
  content: 'wordpress',
  administration: 'wordpress',
  seo: 'wordpress',
  retractation: 'woocommerce',
  click_collect: 'woocommerce',
}

export function getModuleCategory(id: string): ModuleCategory {
  return MODULE_CATEGORIES[id] ?? 'wordpress'
}

export interface ModuleGroup {
  id: ModuleCategory
  label: string
  description: string
}

/** Ordre d'affichage des sections du tableau de bord. */
export const MODULE_GROUPS: ModuleGroup[] = [
  {
    id: 'wordpress',
    label: 'WordPress',
    description: 'Conformité, réputation et identité du site',
  },
  {
    id: 'woocommerce',
    label: 'WooCommerce',
    description: 'Outils dédiés à la boutique : retrait en magasin et rétractation',
  },
]
