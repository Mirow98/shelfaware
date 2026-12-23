// As contas de "Seu mês". O servidor manda só os dias; totais, porcentagens e o
// maior dia saem deles, para números e barras nunca discordarem.
import type { TFunction } from 'i18next'
import type { MonthNumbers } from '../../app/home'

/** As mídias cujo tempo se soma, na ordem em que se empilham nas barras. */
export const TIMED = ['movie', 'tv', 'anime', 'game']
/** As que só se contam: capítulos, edições, páginas e partidas. */
export const COUNTED = ['manga', 'comic', 'book', 'boardgame']

export type Total = { amount: number; minutes: number }

export function totalsOf(numbers: MonthNumbers): Record<string, Total> {
  const totals: Record<string, Total> = {}
  for (const { parts } of numbers.days) {
    for (const part of parts) {
      const total = (totals[part.media_type] ??= { amount: 0, minutes: 0 })
      total.amount += part.amount
      total.minutes += part.minutes
    }
  }
  return totals
}

const minutesOf = (day: MonthNumbers['days'][number]) => day.parts.reduce((sum, part) => sum + part.minutes, 0)

export const longestDay = (numbers: MonthNumbers) => Math.max(0, ...numbers.days.map(minutesOf))

/** Porcentagens inteiras que fecham 100 (os maiores restos sobem). */
export function percentages(values: number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0)
  if (!sum) return values.map(() => 0)
  const exact = values.map((value) => (value / sum) * 100)
  const whole = exact.map(Math.floor)
  exact
    .map((value, index) => [value - whole[index], index])
    .sort((a, b) => b[0] - a[0])
    .slice(0, 100 - whole.reduce((a, b) => a + b, 0))
    .forEach(([, index]) => (whole[index] += 1))
  return whole
}

/** "40 min", "5 h" ou "1 h 05 min". */
export function formatMinutes(minutes: number, t: TFunction): string {
  if (minutes < 60) return t('card.minutes', { n: minutes })
  const hours = t('card.hours', { n: Math.floor(minutes / 60) })
  const rest = minutes % 60
  return rest ? `${hours} ${t('card.minutes', { n: String(rest).padStart(2, '0') })}` : hours
}

/** Horas inteiras, como o mês as conta: "19 h"; abaixo de uma, os minutos. */
export function wholeHours(minutes: number, t: TFunction): string {
  return minutes < 60 ? t('card.minutes', { n: minutes }) : t('card.hours', { n: Math.floor(minutes / 60) })
}

/** "2 filmes", "14 ep. de anime", "19 h jogadas". */
export function amountText(type: string, amount: number, t: TFunction): string {
  if (type === 'game') return t('home.played', { time: wholeHours(amount, t) })
  return t(`month.amount.${type}`, { count: amount })
}

/** "2026-12" e um passo em meses. */
export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number)
  const index = year * 12 + number - 1 + by
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

export function monthDate(month: string, day = 1): Date {
  const [year, number] = month.split('-').map(Number)
  return new Date(year, number - 1, day)
}

export const daysIn = (month: string) => monthDate(shiftMonth(month, 1), 0).getDate()

export const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

/** "Dezembro de 2026". */
export const monthTitle = (month: string, language: string) =>
  capitalized(new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(monthDate(month)))

/** "novembro", ou "nov.". */
export const monthName = (month: string, language: string, length: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat(language, { month: length }).format(monthDate(month))
