// O que o Crunchyroll responde, no formato que o servidor recebe (spec 0005).
// Adaptado de Universal Trakt Scrobbler (MIT), ver NOTICE.md.
import type { Viewing } from '../../api'
import { Changed } from '../types'

export type Item = {
  /** O que distingue este item dos outros do histórico. */
  key: string
  date: number
  /** `null` no que fica de fora: clipe, show ou o que saiu do catálogo. */
  viewing: Viewing | null
}

type Loose = Record<string, unknown>

const object = (value: unknown) => (typeof value === 'object' && value !== null ? (value as Loose) : {})
const count = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined)
// "(English Dub)" e afins: o catálogo não os tem.
const AUDIO = / \((?:[\w-]+ )?(?:Dub|Dubbed|Sub|Subbed|Subtitled)\)/gi
const text = (value: unknown) => (typeof value === 'string' ? value.replace(AUDIO, '').trim() : '')
const MOVIE = /(?:^|[-\s])(?:movies?|mov)(?:[-\s]|$)/i
const VIDEO = new Set(['episode', 'movie'])

/** Quanto foi visto. `playhead` vem em segundos; a duração, em milissegundos. */
function progress(item: Loose, duration: unknown) {
  if (item.fully_watched === true) return 100
  const { playhead } = item
  if (typeof playhead !== 'number' || typeof duration !== 'number' || duration <= 0) return 0
  return Math.floor(Math.min(100, Math.max(0, ((playhead * 1000) / duration) * 100)))
}

/** O dia em que o episódio foi ao ar, quando é um de verdade. */
const aired = (value: unknown) => /^(?:19|20)\d\d-\d\d-\d\d/.exec(typeof value === 'string' ? value : '')?.[0]

/** `null` para o que não é filme nem episódio, ou veio sem o que o descreve. */
function viewing(item: Loose, id: string, date: number): Viewing | null {
  const panel = object(item.panel)
  if (panel.type !== undefined && !VIDEO.has(panel.type as string)) return null
  const meta = object(panel.episode_metadata ?? panel.movie_metadata)
  if (!Object.keys(meta).length) return null
  const name = text(panel.title)
  const series = text(meta.series_title)
  const common = {
    external_id: id,
    watched_at: new Date(date).toISOString(),
    progress: progress(item, meta.duration_ms),
  }
  const number = count(meta.episode_number)
  const film =
    panel.type === 'movie' ||
    number === undefined ||
    name.toLowerCase() === 'movie' ||
    [meta.season_title, meta.season_slug_title, meta.series_slug_title].some((one) => MOVIE.test(String(one ?? '')))
  if (film) {
    // Pode ser um filme ou um especial: quem decide é o catálogo, ou a pessoa.
    const title = name && name.toLowerCase() !== 'movie' ? name : text(meta.season_title) || series
    if (!title) return null
    return { kind: 'unknown', title, ...(name && { episode_name: name }), ...common }
  }
  const show = typeof meta.series_id === 'string' ? meta.series_id : ''
  if (!series || !show) return null
  const season = count(meta.season_number)
  const day = aired(meta.episode_air_date)
  const seasonName = text(meta.season_title)
  return {
    kind: 'episode',
    title: series,
    external_series_id: show,
    ...(name && { episode_name: name }),
    ...(seasonName && { season_name: seasonName }),
    ...(season !== undefined && { season }),
    episode: number,
    ...(day && { air_date: day }),
    ...common,
  }
}

function item(value: unknown): Item & { video: boolean } {
  const one = object(value)
  const date = Date.parse(String(one.date_played))
  if (typeof one.id !== 'string' || !one.id || !Number.isFinite(date)) throw new Changed()
  const { type } = object(one.panel)
  return {
    key: `${one.id} ${date}`,
    date,
    viewing: viewing(one, one.id, date),
    video: one.panel !== undefined && one.panel !== null && (type === undefined || VIDEO.has(type as string)),
  }
}

/** Os itens de uma página, do mais novo para o mais antigo, e se há outra. */
export function readHistory(body: string): { items: Item[]; next: boolean } {
  let answer: Loose
  try {
    answer = object(JSON.parse(body))
  } catch {
    throw new Changed()
  }
  if (!Array.isArray(answer.data)) throw new Changed()
  const items = answer.data.map(item)
  // Uma página em que nada de vídeo se lê é outro formato.
  if (items.some((one) => one.video) && !items.some((one) => one.viewing)) throw new Changed()
  return { items, next: !!object(answer.meta).next_page }
}
