import {
  BarChart3,
  BookText,
  Calendar,
  House,
  LibraryBig,
  List,
  Plus,
  Search,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'

export type Section = {
  id: string
  path: string
  label:
    | 'nav.home'
    | 'nav.library'
    | 'nav.search'
    | 'nav.recommendations'
    | 'nav.calendar'
    | 'nav.trending'
    | 'nav.dashboard'
    | 'nav.lists'
    | 'nav.journal'
    | 'nav.create'
  icon: LucideIcon
  /** Tela equivalente do Yamtrack, enquanto a nova não existe. */
  yamtrack?: () => string
}

export const HOME: Section = { id: 'home', path: '/', label: 'nav.home', icon: House }

export const LIBRARY: Section = { id: 'library', path: '/biblioteca', label: 'nav.library', icon: LibraryBig }
export const SEARCH: Section = { id: 'search', path: '/buscar', label: 'nav.search', icon: Search }

export const RECOMMENDATIONS: Section = {
  id: 'recommendations',
  path: '/recomendacoes',
  label: 'nav.recommendations',
  icon: Sparkles,
}
export const CALENDAR: Section = {
  id: 'calendar',
  path: '/calendario',
  label: 'nav.calendar',
  icon: Calendar,
  yamtrack: () => '/calendar',
}
export const TRENDING: Section = { id: 'trending', path: '/em-alta', label: 'nav.trending', icon: TrendingUp }
export const DASHBOARD: Section = {
  id: 'dashboard',
  path: '/dashboard',
  label: 'nav.dashboard',
  icon: BarChart3,
  yamtrack: () => '/statistics',
}
export const LISTS: Section = { id: 'lists', path: '/listas', label: 'nav.lists', icon: List, yamtrack: () => '/lists' }
export const JOURNAL: Section = {
  id: 'journal',
  path: '/diario',
  label: 'nav.journal',
  icon: BookText,
  yamtrack: () => '/journal',
}
export const CREATE: Section = {
  id: 'create',
  path: '/cadastrar',
  label: 'nav.create',
  icon: Plus,
  yamtrack: () => '/create',
}

/** Menu lateral: dois grupos separados por uma linha, como no mock. */
export const SIDEBAR_GROUPS = [
  [HOME, LIBRARY, RECOMMENDATIONS, CALENDAR, TRENDING, DASHBOARD],
  [LISTS, JOURNAL, CREATE],
]
export const BOTTOM_BAR = [HOME, LIBRARY, SEARCH, CALENDAR]
export const BOTTOM_MORE = [RECOMMENDATIONS, TRENDING, DASHBOARD, LISTS, JOURNAL, CREATE]
export const ALL_SECTIONS = [...SIDEBAR_GROUPS.flat(), SEARCH]
