// Mês, visão, filtro e dia escolhido moram no endereço: voltar de uma página de título
// cai no mesmo lugar.

/** O que o mês mostra; sem valor, o consumo e os lançamentos não vistos. */
export const SHOWS = ['lancamentos', 'vi'] as const

export type Show = (typeof SHOWS)[number]

export type CalendarSearch = { mes?: string; vista?: 'diario'; mostrar?: Show; dia?: string }

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

const matching = (value: unknown, pattern: RegExp) =>
  typeof value === 'string' && pattern.test(value) ? value : undefined

/** O endereço vem de fora: o que não fizer sentido é ignorado. */
export function parseCalendarSearch(raw: Record<string, unknown>): CalendarSearch {
  return {
    mes: matching(raw.mes, MONTH),
    vista: raw.vista === 'diario' ? 'diario' : undefined,
    mostrar: SHOWS.includes(raw.mostrar as Show) ? (raw.mostrar as Show) : undefined,
    dia: matching(raw.dia, DAY),
  }
}
