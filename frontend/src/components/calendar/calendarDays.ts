// As contas do mês: os dias da grade e o que cada filtro deixa ver.
import type { CalendarDay, CalendarDone, CalendarRelease } from '../../app/calendar'
import type { Show } from '../../routes/calendar-search'
import { dayKey } from '../home/releaseDays'
import { monthDate } from '../home/month'

export type Content = { done: CalendarDone[]; releases: CalendarRelease[]; goals: CalendarDay['goals'] }

/** Um título num dia: o que se consumiu dele ou o que sai dele. */
export type Mark =
  | { title: number; done: CalendarDone; releases?: never }
  | { title: number; done?: never; releases: CalendarRelease[] }

/**
 * "Tudo" é o consumo e o que saiu sem ser visto: um episódio visto no dia em
 * que saiu não aparece duas vezes.
 */
export function visible(day: CalendarDay | undefined, show: Show | undefined): Content {
  if (!day) return { done: [], releases: [], goals: [] }
  // O fim de uma meta é algo que vem, como um lançamento.
  if (show === 'lancamentos') return { done: [], releases: day.releases, goals: day.goals }
  if (show === 'vi') return { done: day.done, releases: [], goals: [] }
  return { done: day.done, releases: day.releases.filter((release) => !release.seen), goals: day.goals }
}

/** Uma capa por título: uma temporada lançada inteira é uma só. */
export function marksOf({ done, releases }: Pick<Content, 'done' | 'releases'>): Mark[] {
  const byTitle = new Map<number, CalendarRelease[]>()
  for (const release of releases) {
    const same = byTitle.get(release.title)
    if (same) same.push(release)
    else byTitle.set(release.title, [release])
  }
  return [
    ...done.map((one) => ({ title: one.title, done: one })),
    ...[...byTitle].map(([title, same]) => ({ title, releases: same })),
  ]
}

export type DiaryDay = Content & { date: string; added: number[] }

/**
 * Os dias do diário, do mais novo ao mais antigo. O que entrou na fila
 * não é consumo nem lançamento: só aparece em "Tudo".
 */
export function diaryDays(days: CalendarDay[], show: Show | undefined): DiaryDay[] {
  return days
    .map((day) => ({ ...visible(day, show), date: day.date, added: show ? [] : day.added }))
    .filter((day) => day.done.length + day.releases.length + day.goals.length + day.added.length > 0)
    .reverse()
}

export const unseen = (mark: Mark) => !!mark.releases?.some((release) => !release.seen)

/** As seis semanas que a grade mostra: a altura não muda de um mês para outro. */
export function gridDays(month: string, weekStart: 'monday' | 'sunday'): string[] {
  const lead = (monthDate(month).getDay() - (weekStart === 'monday' ? 1 : 0) + 7) % 7
  return Array.from({ length: 42 }, (_, index) => dayKey(monthDate(month, index + 1 - lead)))
}

export const dayMinutes = (done: CalendarDone[]) => done.reduce((sum, one) => sum + (one.minutes ?? 0), 0)
