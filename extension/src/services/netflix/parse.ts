// O que a Netflix responde, no formato que o servidor recebe (spec 0005).
// Adaptado de Universal Trakt Scrobbler (MIT), ver NOTICE.md.
import type { Viewing } from '../../api'
import { Changed } from '../types'

export type Item = {
  movieID: number
  date: number
  title: string
  series?: number
  seriesTitle?: string
  episodeTitle?: string
  bookmark?: unknown
  duration?: unknown
}

export type Episode = {
  name: string
  season?: number
  episode?: number
  seasonSize?: number
  seasonName?: string
  progress?: number
}

type Loose = Record<string, unknown>

const object = (value: unknown) => (typeof value === 'object' && value !== null ? (value as Loose) : {})
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const count = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined)

function item(value: unknown): Item {
  const one = object(value)
  const known =
    Number.isInteger(one.movieID) &&
    Number.isFinite(one.date) &&
    (one.date as number) > 0 &&
    typeof one.title === 'string' &&
    (one.series === undefined || (Number.isInteger(one.series) && !!text(one.seriesTitle)))
  if (!known) throw new Changed()
  return one as Item
}

/** Os itens de uma página; vazio depois da última. */
export function readHistory(body: string, page: number): Item[] {
  let answer: unknown
  try {
    answer = JSON.parse(body)
  } catch {
    throw new Changed()
  }
  const aui = object(object(object(answer).jsonGraph).aui)
  if (!Object.keys(aui).length) throw new Changed()
  const items = object(object(aui.viewingActivity).value).viewedItems
  if (items === undefined && page > 0) return []
  if (!Array.isArray(items)) throw new Changed()
  return items.map(item)
}

/** Quanto foi visto, quando a Netflix diz. */
export function percentage(position: unknown, runtime: unknown, credits?: unknown) {
  if (typeof position !== 'number' || typeof runtime !== 'number' || position <= 0 || runtime <= 0) return undefined
  // Nos créditos, já acabou.
  if (typeof credits === 'number' && credits > 0 && position >= credits) return 100
  return Math.floor(Math.min(100, (position / runtime) * 100))
}

/** Os episódios de uma série, pelo identificador; `null` se a resposta não é de série. */
export function readSeries(body: string): Map<number, Episode> | null {
  let video: Loose
  try {
    video = object(object(JSON.parse(body)).video)
  } catch {
    return null
  }
  if (video.type !== 'show' || !Array.isArray(video.seasons)) return null
  const found = new Map<number, Episode>()
  for (const each of video.seasons) {
    const season = object(each)
    if (!Array.isArray(season.episodes)) continue
    // Numeração escondida é coletânea: os números não querem dizer nada.
    const hidden = video.hiddenEpisodeNumbers === true || season.hiddenEpisodeNumbers === true
    const number = count(season.seq)
    for (const value of season.episodes) {
      const one = object(value)
      if (typeof one.id !== 'number') continue
      const episode = count(one.seq)
      found.set(one.id, {
        name: text(one.title),
        seasonName: text(season.title) || text(season.longName) || undefined,
        ...(!hidden &&
          number !== undefined &&
          episode !== undefined && { season: number, episode, seasonSize: season.episodes.length }),
        progress: percentage(object(one.bookmark).offset, one.runtime, one.creditsOffset),
      })
    }
  }
  return found
}

export function viewing(item: Item, episode?: Episode): Viewing {
  const watched_at = new Date(item.date).toISOString()
  const external_id = String(item.movieID)
  const progress = episode?.progress ?? percentage(item.bookmark, item.duration)
  const known = progress === undefined ? {} : { progress }
  if (item.series === undefined) {
    return { kind: 'movie', title: item.title.trim(), external_id, watched_at, ...known }
  }
  return {
    kind: 'episode',
    title: item.seriesTitle!.trim(),
    external_id,
    external_series_id: String(item.series),
    watched_at,
    episode_name: episode?.name || text(item.episodeTitle) || item.title.trim(),
    ...(episode?.seasonName && { season_name: episode.seasonName }),
    ...(episode?.season !== undefined && {
      season: episode.season,
      episode: episode.episode,
      season_size: episode.seasonSize,
    }),
    ...known,
  }
}
