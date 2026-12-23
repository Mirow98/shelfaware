import type { SyncTitle } from '../../app/sync'

export const PRIMARY = 'h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar aria-disabled:opacity-60'
export const SECONDARY =
  'h-11 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected aria-disabled:opacity-60'
export const HEADING = 'text-lg font-bold'
export const CARD = 'rounded-lg bg-panel p-4'

export const named = (title: string, year: number | null) => (year ? `${title} (${year})` : title)

/** O nome do catálogo que o nome do serviço virou, se virou. */
export const matchOf = (title: SyncTitle) =>
  title.match === 'matched' && title.matched_title ? named(title.matched_title, title.matched_year) : ''
