/**
 * "2025-11-03T14:00:00-03:00" ou "2025-11-03" → a data como a instância a vê.
 * Os primeiros dez caracteres já são o dia no fuso dela.
 */
export function toDay(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** "3 de nov." ou, de outro ano, "3 de nov. de 2024". */
export function formatDay(value: string, language: string): string {
  const day = toDay(value)
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    ...(day.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  }).format(day)
}

export function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(language).format(value)
}

export const isFuture = (value: string) => toDay(value) > new Date()
