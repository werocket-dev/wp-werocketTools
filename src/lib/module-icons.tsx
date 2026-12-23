import {
  IconBuildingStore, IconBuilding, IconLogin2, IconShieldLock, IconFiles, IconWorldSearch, IconCookie, IconPuzzle, IconStar, IconArrowBackUp, type Icon,
} from '@tabler/icons-react'

const MAP: Record<string, Icon> = {
  cookies: IconCookie,
  google_reviews: IconStar,
  retractation: IconArrowBackUp,
  click_collect: IconBuildingStore,
  company_info: IconBuilding,
  login_page: IconLogin2,
  security: IconShieldLock,
  content: IconFiles,
  seo: IconWorldSearch,
}

export function ModuleIcon({ id, size = 18, className }: {
  id: string
  size?: number
  className?: string
}) {
  const Icon = MAP[id] ?? IconPuzzle
  return <Icon size={size} className={className} />
}
