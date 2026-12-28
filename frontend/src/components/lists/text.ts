// Os textos que mais de uma tela de listas usa.
import type { TFunction } from 'i18next'
import type { ListCard, ListItem } from '../../app/lists'
import { parseDay } from '../home/releaseDays'
import type { Pace, Rate } from './pace'

/** "31 de janeiro"; o ano só quando não é o corrente. */
export function dayText(day: string, today: string, language: string, short = false): string {
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: short ? 'short' : 'long',
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  }).format(parseDay(day))
}

/** Sob o nome de uma meta: até quando vai, ou quando foi. */
export function periodText(
  goal: NonNullable<ListCard['goal']>,
  closed: boolean,
  pace: Pace,
  today: string,
  language: string,
  t: TFunction,
): string {
  const from = dayText(goal.start, today, language)
  const date = dayText(goal.end, today, language)
  if (closed) return t('lists.range', { from, to: date })
  if (pace.startsIn) return t('lists.fromTo', { from, to: date })
  if (!pace.daysLeft) return t('lists.endsToday', { date })
  return t('lists.until', { date, count: pace.daysLeft })
}

export function rateText(rate: Rate, t: TFunction): string {
  return 'every' in rate ? t('lists.every', { count: rate.every }) : t('lists.perDay', { count: rate.perDay })
}

/** Quando estreia, com a precisão que a fonte dá: o dia, o mês ou o ano. */
export function premiereText(date: string, today: string, language: string, t: TFunction): string {
  if (!date) return t('lists.item.noDate')
  const written =
    date.length === 10
      ? dayText(date, today, language)
      : date.length === 7
        ? new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(parseDay(`${date}-01`))
        : date
  return t(date.length === 10 ? 'lists.item.premieres' : 'lists.item.premieresIn', { date: written })
}

/** O nome de um título da lista: temporada e episódio levam o número. */
export function itemName(item: Pick<ListItem, 'title' | 'media_type' | 'season_number' | 'episode_number'>, t: TFunction) {
  const { title, season_number: season, episode_number: episode } = item
  if (item.media_type === 'season') return t('lists.item.season', { title, season })
  if (item.media_type === 'episode') return t('lists.item.episode', { title, season, episode })
  return title
}
