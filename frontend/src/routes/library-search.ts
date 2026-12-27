// Busca, filtros e ordenação moram no endereço: voltar no navegador os mantém.
import type { components } from '../api/schema'

export type Status = components['schemas']['StatusEnum']
export type MediaType = components['schemas']['MediaTypeEnum']

export const STATUSES: Status[] = ['In progress', 'Planning', 'Owned', 'Completed', 'Paused', 'Dropped']
export const SORTS = ['touched', 'added', 'finished', 'score', 'title'] as const
export const MIN_SCORES = [6, 7, 8, 9]

export type Sort = (typeof SORTS)[number]

export type LibrarySearch = {
  q?: string
  status?: Status[]
  min?: number
  unrated?: boolean
  fav?: boolean
  /** Só na biblioteca de músicas: as que têm nota. */
  scored?: boolean
  tags?: string[]
  /** Como a fonte os nomeia; qualquer um deles. */
  genres?: string[]
  /** Ano de lançamento, do primeiro ao último. */
  from?: number
  to?: number
  /** Quem fez: estúdios de anime, filme e série; de jogo, quem desenvolveu e quem publicou. */
  studios?: string[]
  developers?: string[]
  publishers?: string[]
  /** Onde o jogo existe. */
  platforms?: string[]
  /** Onde a pessoa marcou que jogou. */
  played?: string[]
  /** Só os jogos que estão na Steam da pessoa. */
  steam?: boolean
  sort?: Sort
  /** Buscando no catálogo online, e não na biblioteca. */
  online?: boolean
  /** O tipo buscado online quando o topo está em "Todas". */
  type?: MediaType | 'music'
  /** Chegou pelo botão de busca: foca o campo. */
  focus?: boolean
}

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

export const YEARS = { min: 1500, max: 2100 }

const year = (value: unknown): number | undefined =>
  Number.isInteger(value) && (value as number) >= YEARS.min && (value as number) <= YEARS.max ? (value as number) : undefined

const some = (value: unknown): string[] | undefined => {
  const found = list(value)
  return found.length ? found : undefined
}

/** O endereço vem de fora: o que não fizer sentido é ignorado. */
export function parseLibrarySearch(raw: Record<string, unknown>): LibrarySearch {
  const status = list(raw.status).filter((value): value is Status => STATUSES.includes(value as Status))
  return {
    q: typeof raw.q === 'string' && raw.q ? raw.q : undefined,
    status: status.length ? status : undefined,
    min: MIN_SCORES.includes(raw.min as number) ? (raw.min as number) : undefined,
    unrated: raw.unrated === true || undefined,
    fav: raw.fav === true || undefined,
    scored: raw.scored === true || undefined,
    tags: some(raw.tags),
    genres: some(raw.genres),
    from: year(raw.from),
    to: year(raw.to),
    studios: some(raw.studios),
    developers: some(raw.developers),
    publishers: some(raw.publishers),
    platforms: some(raw.platforms),
    played: some(raw.played),
    steam: raw.steam === true || undefined,
    sort: SORTS.includes(raw.sort as Sort) && raw.sort !== 'touched' ? (raw.sort as Sort) : undefined,
    online: raw.online === true || undefined,
    // Um tipo desconhecido é descartado por quem usa, que conhece os habilitados.
    type: typeof raw.type === 'string' && raw.type ? (raw.type as LibrarySearch['type']) : undefined,
    focus: raw.focus === true || undefined,
  }
}

/** Quantos filtros estão ligados (o texto e a ordenação não contam). */
export function activeFilters(search: LibrarySearch): number {
  return (
    (search.status?.length ?? 0) +
    (search.tags?.length ?? 0) +
    (search.genres?.length ?? 0) +
    (search.studios?.length ?? 0) +
    (search.developers?.length ?? 0) +
    (search.publishers?.length ?? 0) +
    (search.platforms?.length ?? 0) +
    (search.played?.length ?? 0) +
    // O intervalo de anos é um filtro só.
    [search.min !== undefined, search.unrated, search.fav, search.steam, search.from || search.to].filter(Boolean).length
  )
}
