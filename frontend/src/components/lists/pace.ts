// O ritmo de uma meta: onde se está, o que falta por dia e quando termina.
// Os dias são "AAAA-MM-DD" no fuso do servidor, como vêm dele.
import { daysBetween, dayKey, parseDay } from '../home/releaseDays'
import type { ListCard } from '../../app/lists'

export type PaceState = 'full' | 'over' | 'soon' | 'waiting' | 'premiere' | 'empty' | 'ahead' | 'onPace' | 'behind'

/** Um título a cada `n` dias, ou `n` por dia. */
export type Rate = { every: number } | { perDay: number }

export type Pace = {
  state: PaceState
  /** Os títulos que contam: o que ainda não estreou fica de fora (spec 0029). */
  counted: number
  /** Dos que aguardam estreia, os que saem dentro do prazo. */
  within: number
  left: number
  /** Dias daqui até o fim; 0 é hoje. */
  daysLeft: number
  /** Dias até começar; 0 para as que já começaram. */
  startsIn: number
  /** Quanto do prazo já passou, de 0 a 1; null fora do prazo. */
  gone: number | null
  /** O que já está feito, de 0 a 1. */
  ratio: number
  need: Rate | null
  minutesPerDay: number
  /** Quando termina no ritmo de agora; null sem o que medir. */
  end: string | null
  /** Dias de folga em relação ao prazo; negativo é atraso. */
  spare: number
}

/** Folga, para mais ou para menos, em que ainda se está "no ritmo". */
const TOLERANCE = 0.05

export function rate(days: number, titles: number): Rate {
  const each = days / titles
  if (each >= 1.5) return { every: Math.floor(each) }
  return each >= 1 ? { every: 1 } : { perDay: Math.ceil(titles / days) }
}

type Measured = Pick<ListCard, 'total' | 'waiting' | 'waiting_within' | 'done' | 'done_in_period' | 'minutes_left'> & {
  goal: { start: string; end: string }
}

export function paceOf({ goal, total, waiting, waiting_within: within, done, done_in_period, minutes_left }: Measured, today: string): Pace {
  const { start, end } = goal
  const counted = total - waiting
  const left = counted - done
  const daysLeft = Math.max(0, daysBetween(today, end))
  const startsIn = Math.max(0, daysBetween(today, start))
  const length = daysBetween(start, end)
  const full = counted > 0 && left === 0 && !within
  const running = !full && today >= start && today <= end
  const gone = running ? (length ? daysBetween(start, today) / length : 0) : null
  const ratio = counted ? done / counted : 0

  const state: PaceState = full
    ? 'full'
    : today > end
      ? 'over'
      : startsIn
        ? 'soon'
        : !total
          ? 'empty'
          : !counted
            ? 'premiere'
            : !left
              ? 'waiting'
          : ratio > gone! + TOLERANCE
            ? 'ahead'
            : ratio >= gone! - TOLERANCE
              ? 'onPace'
              : 'behind'

  // Antes de começar, o prazo inteiro está pela frente.
  const span = Math.max(1, startsIn ? length + 1 : daysLeft)
  const open = state !== 'full' && state !== 'over' && left > 0

  let projected: string | null = null
  let spare = 0
  // Só o que foi feito no prazo mede o ritmo: o de antes não levou tempo nenhum.
  if (running && done_in_period > 0 && left > 0) {
    const elapsed = Math.max(1, daysBetween(start, today))
    const more = Math.ceil((elapsed / done_in_period) * left)
    const day = parseDay(today)
    day.setDate(day.getDate() + more)
    projected = dayKey(day)
    spare = daysBetween(projected, end)
  }

  return {
    state,
    counted,
    within,
    left,
    daysLeft,
    startsIn,
    gone,
    ratio,
    need: open ? rate(span, left) : null,
    minutesPerDay: open ? Math.ceil(minutes_left / span) : 0,
    end: projected,
    spare,
  }
}
