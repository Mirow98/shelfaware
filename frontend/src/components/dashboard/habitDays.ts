// A grade do hábito: as semanas de um ano e o tom de cada dia.
import { monthDate } from '../home/month'
import { dayKey } from '../home/releaseDays'

/** Nada, até 1 h, até 2 h, até 4 h, mais. Sem duração conhecida conta como o primeiro tom. */
export function levelOf(minutes: number | undefined): number {
  if (minutes === undefined) return 0
  return minutes <= 60 ? 1 : minutes <= 120 ? 2 : minutes <= 240 ? 3 : 4
}

export const RAMP = ['#30343d', '#545b6c', '#757e94', '#a3acc2', '#eeeff1']

export type Week = {
  /** Sete dias; nulo é de outro ano ou ainda não chegou. */
  days: (string | null)[]
  /** O mês que começa nesta semana, como "2026-03". */
  month: string | null
}

/** As semanas do ano inteiro, começando no dia que o usuário usa. */
export function weeksOf(year: number, end: string, weekStart: 'monday' | 'sunday'): Week[] {
  const first = monthDate(`${year}-01`)
  const lead = (first.getDay() - (weekStart === 'monday' ? 1 : 0) + 7) % 7
  const length = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365
  return Array.from({ length: Math.ceil((lead + length) / 7) }, (_, week) => {
    const keys = Array.from({ length: 7 }, (_, index) => dayKey(monthDate(`${year}-01`, 1 - lead + week * 7 + index)))
    const starting = keys.find((key) => key.startsWith(`${year}-`) && key.endsWith('-01'))
    return {
      days: keys.map((key) => (key.startsWith(`${year}-`) && key <= end ? key : null)),
      month: starting?.slice(0, 7) ?? null,
    }
  })
}

/** Os dias da semana na ordem do usuário, como índices de segunda (0) a domingo (6). */
export const weekdayOrder = (weekStart: 'monday' | 'sunday') =>
  weekStart === 'monday' ? [0, 1, 2, 3, 4, 5, 6] : [6, 0, 1, 2, 3, 4, 5]

/** "segunda-feira": 2024 começa numa segunda. */
export const weekdayName = (index: number, language: string, length: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat(language, { weekday: length }).format(monthDate('2024-01', 1 + index)).replace('.', '')
