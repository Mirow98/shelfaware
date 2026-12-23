import {
  BarChart3,
  Calendar,
  House,
  LibraryBig,
  List,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'

export type Section = {
  id: string
  path: string
  label:
    | 'nav.home'
    | 'nav.library'
    | 'nav.search'
    | 'nav.discover'
    | 'nav.calendar'
    | 'nav.dashboard'
    | 'nav.lists'
    | 'nav.create'
    | 'nav.sync'
  icon: LucideIcon
  /** Tela equivalente do Yamtrack, enquanto a nova não existe. */
  yamtrack?: () => string
}

export const HOME: Section = { id: 'home', path: '/', label: 'nav.home', icon: House }

export const LIBRARY: Section = { id: 'library', path: '/biblioteca', label: 'nav.library', icon: LibraryBig }
export const SEARCH: Section = { id: 'search', path: '/buscar', label: 'nav.search', icon: Search }

export const DISCOVER: Section = {
  id: 'discover',
  path: '/descobrir',
  label: 'nav.discover',
  icon: Sparkles,
}
export const CALENDAR: Section = {
  id: 'calendar',
  path: '/calendario',
  label: 'nav.calendar',
  icon: Calendar,
}
export const DASHBOARD: Section = {
  id: 'dashboard',
  path: '/dashboard',
  label: 'nav.dashboard',
  icon: BarChart3,
}
export const LISTS: Section = { id: 'lists', path: '/listas', label: 'nav.lists', icon: List, yamtrack: () => '/lists' }
export const CREATE: Section = {
  id: 'create',
  path: '/cadastrar',
  label: 'nav.create',
  icon: Plus,
  yamtrack: () => '/create',
}

export const SYNC: Section = { id: 'sync', path: '/sincronizacao', label: 'nav.sync', icon: RefreshCw }

/** Menu lateral: dois grupos separados por uma linha, como no mock. */
export const SIDEBAR_GROUPS = [
  [HOME, LIBRARY, DISCOVER, CALENDAR, DASHBOARD],
  [LISTS, CREATE, SYNC],
]
export const BOTTOM_BAR = [HOME, LIBRARY, SEARCH, CALENDAR]
export const BOTTOM_MORE = [DISCOVER, DASHBOARD, LISTS, CREATE, SYNC]
export const ALL_SECTIONS = [...SIDEBAR_GROUPS.flat(), SEARCH]
