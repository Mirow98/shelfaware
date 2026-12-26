import type { TFunction } from 'i18next'
import type { CalendarDone } from '../../app/calendar'
import { amountText, capitalized, wholeHours } from '../home/month'
import { parseDay } from '../home/releaseDays'
import type { Mark } from './calendarDays'

/** [3, 4, 5, 7] → "3–5, 7". */
function runs(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  const groups: number[][] = []
  for (const number of sorted) {
    const last = groups.at(-1)
    if (last && number === last[1] + 1) last[1] = number
    else groups.push([number, number])
  }
  return groups.map(([first, end]) => (first === end ? `${first}` : `${first}–${end}`)).join(', ')
}

function episodesText(episodes: CalendarDone['episodes'], t: TFunction): string {
  const seasons = [...new Set(episodes.map((episode) => episode.season))]
  return seasons
    .map((season) => {
      const numbers = episodes.filter((episode) => episode.season === season).map((episode) => episode.number)
      if (season === 0) return t('calendar.specials', { numbers: runs(numbers) })
      return new Set(numbers).size === 1
        ? t('releases.episodeOfSeason', { season, number: numbers[0] })
        : t('calendar.episodesOfSeason', { season, numbers: runs(numbers) })
    })
    .join(' · ')
}

const NUMBERED = { anime: 'releases.episode', manga: 'releases.chapter', comic: 'releases.issue' } as const

/** O que se viu, leu ou jogou de um título num dia. */
export function doneText(type: string, done: CalendarDone, t: TFunction): string {
  if (type === 'movie') return done.amount > 1 ? t('calendar.times', { count: done.amount }) : t('calendar.kind.movie')
  if (type === 'game') return t('calendar.played')
  if (type === 'tv' && done.episodes.length) return episodesText(done.episodes, t)
  // Os episódios de um anime podem pular alguns.
  if (type === 'anime' && done.numbers.length > 1) {
    const listed = runs(done.numbers)
    if (listed.includes(',')) return t('calendar.animeList', { numbers: listed })
  }
  if (type in NUMBERED && done.first !== null && done.last !== null) {
    const kind = type as keyof typeof NUMBERED
    return done.first === done.last
      ? t(NUMBERED[kind], { number: done.last })
      : t(`calendar.range.${kind}`, { first: done.first, last: done.last })
  }
  return amountText(type, done.amount, t)
}

const PILLS: Record<string, string> = {
  movie: 'times',
  boardgame: 'times',
  tv: 'episodes',
  anime: 'episodes',
  manga: 'chapters',
  comic: 'issues',
  book: 'pages',
}

/** O número curto em cima da capa: horas de um jogo, ou quantos são. */
export function pillText(type: string, mark: Mark, t: TFunction): string | null {
  if (mark.done && type === 'game') return mark.done.minutes ? wholeHours(mark.done.minutes, t) : null
  const count = mark.done ? mark.done.amount : mark.releases.length
  return count > 1 ? t(`calendar.pill.${PILLS[type] ?? 'times'}`, { n: count }) : null
}

/** "Sábado, 5 de dezembro"; o ano só quando não é o corrente. */
export function longDay(date: string, today: string, language: string): string {
  return capitalized(
    new Intl.DateTimeFormat(language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    }).format(parseDay(date)),
  )
}
