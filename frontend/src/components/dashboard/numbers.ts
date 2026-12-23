// As contas do Dashboard que a tela faz sobre o que o servidor manda.
import type { TFunction } from 'i18next'
import type { Dashboard } from '../../app/dashboard'
import { capitalized, COUNTED, formatMinutes, monthDate, TIMED } from '../home/month'

export type Column = {
  key: string
  /** "mar", ou o ano. */
  label: string
  /** Para onde não cabe: "M", ou "26". */
  short: string
  /** "Março", ou o ano. */
  name: string
  /** Como se escreve no meio de uma frase: "março", "March". */
  said: string
  parts: { media_type: string; minutes: number }[]
  total: number
}

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

const ORDER = [...TIMED, ...COUNTED]

/** As mídias na mesma ordem em todas as seções. */
export const byMedia = <T extends { media_type: string }>(list: T[]) =>
  [...list].sort((a, b) => ORDER.indexOf(a.media_type) - ORDER.indexOf(b.media_type))

/** Como o mês escreve o tempo; a partir de 100 h os minutos só atrapalham: "3.864 h". */
export function longTime(minutes: number, language: string, t: TFunction): string {
  if (minutes < 6000) return formatMinutes(minutes, t)
  return t('card.hours', { n: new Intl.NumberFormat(language).format(Math.round(minutes / 60)) })
}

/** As colunas do gráfico: os meses de um ano, ou os anos de "Tudo". */
export function columnsOf(chart: Dashboard['chart'], language: string): Column[] {
  const month = (key: string, length: 'long' | 'short' | 'narrow') =>
    new Intl.DateTimeFormat(language, { month: length }).format(monthDate(key)).replace('.', '')
  return chart.map(({ key, parts }) => {
    const yearly = key.length === 4
    return {
      key,
      label: yearly ? key : month(key, 'short'),
      short: yearly ? key.slice(2) : month(key, 'narrow'),
      name: yearly ? key : capitalized(month(key, 'long')),
      said: yearly ? key : month(key, 'long'),
      parts,
      total: sum(parts.map((part) => part.minutes)),
    }
  })
}

/** As mídias de tempo que aparecem no gráfico, na ordem em que se empilham. */
export const typesOf = (columns: Column[]) =>
  TIMED.filter((type) => columns.some((column) => column.parts.some((part) => part.media_type === type)))

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000]

/** O passo das três linhas do eixo, em horas. */
export function axisStep(minutes: number): number {
  const hours = minutes / 60
  return STEPS.find((step) => step * 3 >= hours) ?? Math.ceil(hours / 3 / 10000) * 10000
}

/** "1.234 horas"; com menos de uma, os minutos. */
export function totalTime(minutes: number, language: string, t: TFunction): { value: string; unit: string } {
  if (minutes < 60) return { value: String(minutes), unit: t('dashboard.minutes', { count: minutes }) }
  const hours = Math.round(minutes / 60)
  return { value: new Intl.NumberFormat(language).format(hours), unit: t('dashboard.hours', { count: hours }) }
}

/** Quanto o total mudou em relação ao ano anterior, em %; nulo sem com o que comparar. */
export const change = (minutes: number, previous: number | null) =>
  previous ? Math.round((minutes / previous - 1) * 100) : null

/** A mídia que mais tomou tempo e a coluna mais cheia do gráfico. */
export function highlights(times: Dashboard['media_minutes'], columns: Column[]) {
  // O tempo de cada mídia vem do servidor: inclui o que não tem data.
  const leader = [...times].sort((a, b) => b.minutes - a.minutes)[0]
  const fullest = [...columns].sort((a, b) => b.total - a.total)[0]
  return { leader, fullest: fullest?.total ? fullest : undefined }
}
