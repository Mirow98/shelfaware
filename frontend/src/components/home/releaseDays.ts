// Contas de dias do calendário de lançamentos. Um dia é sempre "AAAA-MM-DD", no
// fuso do servidor: aqui não se converte nada, só se conta.

export function parseDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

export function dayKey(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

/** As quatro semanas a partir da semana de hoje. */
export function fourWeeks(today: string, weekStart: 'monday' | 'sunday'): Date[] {
  const now = parseDay(today)
  const first = addDays(now, -((now.getDay() - (weekStart === 'monday' ? 1 : 0) + 7) % 7))
  return Array.from({ length: 28 }, (_, index) => addDays(first, index))
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000)
}
