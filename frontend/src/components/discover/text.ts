// Os textos de uma sugestão: o motivo, o tempo que ela toma e a resposta dada.
import type { TFunction } from 'i18next'
import type { Reason, Reply, Suggestion } from '../../app/discover'
import { formatMinutes } from '../../app/record'
import { genreName } from '../dashboard/genreNames'
import { formatScore } from '../title'

/** Frase com um pedaço em destaque: antes, o destaque e depois. */
export type Parts = [before: string, strong: string, after: string]

// Marca o lugar do destaque na tradução: um título não a contém.
const HERE = '\u0000'

function around(text: string, strong: string): Parts {
  const [before, after = ''] = text.split(HERE)
  return [before, strong, after]
}

export function reasonParts(reason: Reason, t: TFunction, language: string): Parts {
  const title = reason.title ?? ''
  switch (reason.kind) {
    case 'seen':
    case 'played':
    case 'favorite':
      return around(t(`discover.reason.${reason.kind}`, { title: HERE }), title)
    case 'score':
      return around(
        t('discover.reason.score', { title: HERE, score: formatScore(reason.score ?? 0, language).replace(/[.,]0$/, '') }),
        title,
      )
    case 'popular':
      return [t('discover.reason.popular'), '', '']
    case 'variety': {
      const media = t(`media.${reason.media_type ?? 'movie'}`).toLocaleLowerCase(language)
      const key = reason.media_type === 'game' ? 'discover.reason.varietyGame' : 'discover.reason.variety'
      return around(t(key, { media, genre: HERE }), genreName(reason.genre ?? '', language))
    }
    default:
      return around(t('discover.reason.queue', { what: HERE }), t(`discover.reason.${reason.kind}`))
  }
}

export const reasonText = (reason: Reason, t: TFunction, language: string) => reasonParts(reason, t, language).join('')

/** "1 h 48 min", "8 episódios de 45 min", "cerca de 14 h". */
export function durationText(title: Suggestion, t: TFunction, short = false): string | null {
  const { media_type, minutes, episodes } = title
  if (media_type === 'tv' || media_type === 'anime') {
    const time = minutes ? formatMinutes(minutes, t) : null
    if (episodes && time) return t(short ? 'discover.episodesShort' : 'discover.episodes', { count: episodes, time })
    if (episodes) return t('discover.episodesOnly', { count: episodes })
    return time && t('discover.eachEpisode', { time })
  }
  if (!minutes) return null
  if (media_type !== 'game') return formatMinutes(minutes, t)
  // O tempo de um jogo é uma média: os minutos fingiriam uma precisão que não há.
  return t('discover.about', { time: formatMinutes(Math.max(60, Math.round(minutes / 60) * 60), t) })
}

/** "Série · 2023 · 8 episódios de 45 min · Drama, Mistério". */
export function metaText(title: Suggestion, t: TFunction, language: string): string {
  return [
    t(`mediaOne.${title.media_type}`),
    title.year,
    durationText(title, t),
    title.genres
      .slice(0, 3)
      .map((name) => genreName(name, language))
      .join(', '),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "foi para a sua fila", "marcado como visto"… */
export function doneText(kind: Reply['kind'], media: string, t: TFunction): string {
  if (kind === 'seen') return t(media === 'game' ? 'discover.done.played' : 'discover.done.seen')
  return t(`discover.done.${kind}`)
}

/**
 * "8 de janeiro", com o ano quando não é o corrente. A fonte que só sabe o mês,
 * ou o ano, chega como o dia 1: aí só se diz o que ela sabe.
 */
export function releaseText(day: string, language: string): string {
  // Ao meio-dia o fuso do aparelho não muda o dia.
  const date = new Date(`${day}T12:00`)
  if (date.getDate() === 1) {
    return new Intl.DateTimeFormat(language, {
      month: date.getMonth() === 0 ? undefined : 'long',
      year: 'numeric',
    }).format(date)
  }
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(date)
}

/** "há 2 anos": há quanto tempo está na fila. */
export function agoText(moment: string, language: string): string {
  const days = Math.floor((Date.now() - new Date(moment).getTime()) / 86_400_000)
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'always' })
  if (days >= 365) return format.format(-Math.floor(days / 365), 'year')
  if (days >= 30) return format.format(-Math.floor(days / 30), 'month')
  // "na fila ontem" não se diz: conta a partir de um dia.
  return format.format(-Math.max(1, days), 'day')
}
