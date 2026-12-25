// Busca, filtros e ordenação moram no endereço: voltar no navegador os mantém.
import type { components } from '../api/schema'

export type Status = components['schemas']['StatusEnum']
export type MediaType = components['schemas']['MediaTypeEnum']

export const STATUSES: Status[] = ['In progress', 'Planning', 'Owned', 'Wanted', 'Completed', 'Paused', 'Dropped']
export const SORTS = ['touched', 'added', 'finished', 'score', 'title'] as const
export const MIN_SCORES = [6, 7, 8, 9]

export type Sort = (typeof SORTS)[number]

export type LibrarySearch = {
  q?: string
  status?: Status[]
  min?: number
  unrated?: boolean
  fav?: boolean
  tags?: string[]
  sort?: Sort
  /** Buscando no catálogo online, e não na biblioteca. */
  online?: boolean
  /** O tipo buscado online quando o topo está em "Todas". */
  type?: MediaType
  /** Chegou pelo botão de busca: foca o campo. */
  focus?: boolean
}

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

/** O endereço vem de fora: o que não fizer sentido é ignorado. */
export function parseLibrarySearch(raw: Record<string, unknown>): LibrarySearch {
  const status = list(raw.status).filter((value): value is Status => STATUSES.includes(value as Status))
  const tags = list(raw.tags)
  return {
    q: typeof raw.q === 'string' && raw.q ? raw.q : undefined,
    status: status.length ? status : undefined,
    min: MIN_SCORES.includes(raw.min as number) ? (raw.min as number) : undefined,
    unrated: raw.unrated === true || undefined,
    fav: raw.fav === true || undefined,
    tags: tags.length ? tags : undefined,
    sort: SORTS.includes(raw.sort as Sort) && raw.sort !== 'touched' ? (raw.sort as Sort) : undefined,
    online: raw.online === true || undefined,
    // Um tipo desconhecido é descartado por quem usa, que conhece os habilitados.
    type: typeof raw.type === 'string' && raw.type ? (raw.type as MediaType) : undefined,
    focus: raw.focus === true || undefined,
  }
}

/** Quantos filtros estão ligados (o texto e a ordenação não contam). */
export function activeFilters(search: LibrarySearch): number {
  return (
    (search.status?.length ?? 0) +
    (search.tags?.length ?? 0) +
    [search.min !== undefined, search.unrated, search.fav].filter(Boolean).length
  )
}
