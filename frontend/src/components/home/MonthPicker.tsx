import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { capitalized, monthDate, monthTitle, shiftMonth } from './month'

const ROUND = 'grid size-10 flex-none place-items-center rounded-full enabled:hover:bg-control disabled:opacity-40'
const OLDEST = '1900-01'

type Props = {
  /** O mês mostrado, "2026-12". */
  month: string
  /** O mês corrente. */
  current: string
  /** O último mês que se pode escolher; sem ele, o corrente. */
  latest?: string
  onPick: (month: string) => void
}

/** Setas para o mês ao lado e um quadro de mês e ano. */
export function MonthPicker({ month, current, latest = current, onPick }: Props) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const title = monthTitle(month, i18n.language)

  return (
    <div
      ref={root}
      className="relative flex flex-none items-center gap-0.5"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') close()
      }}
      // Saindo com o Tab o quadro não fica aberto para trás. Sem destino foi um
      // clique, que o Safari não transforma em foco.
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button type="button" aria-label={t('month.previous')} title={t('month.previous')} disabled={month <= OLDEST} onClick={() => onPick(shiftMonth(month, -1))} className={ROUND}>
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('month.pickOf', { month: title })}
        onClick={() => setOpen(!open)}
        className="flex h-10 w-44 items-center whitespace-nowrap sm:w-56 justify-center gap-2 rounded-full bg-control text-[15px] font-semibold"
      >
        <CalendarDays size={17} aria-hidden="true" className="max-sm:hidden" />
        {title}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <button type="button" aria-label={t('month.next')} title={t('month.next')} disabled={month >= latest} onClick={() => onPick(shiftMonth(month, 1))} className={ROUND}>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
      {open && (
        <Grid
          month={month}
          current={current}
          latest={latest}
          onPick={(picked) => {
            onPick(picked)
            close()
          }}
        />
      )}
    </div>
  )
}

function Grid({ month, latest, onPick }: Props & { latest: string }) {
  const { t, i18n } = useTranslation()
  const [year, setYear] = useState(() => monthDate(month).getFullYear())
  const chosen = useRef<HTMLButtonElement>(null)
  useEffect(() => chosen.current?.focus(), [])

  const short = new Intl.DateTimeFormat(i18n.language, { month: 'short' })
  const lastYear = monthDate(latest).getFullYear()

  return (
    <div role="dialog" aria-label={t('month.pick')} className="absolute top-12 left-1/2 z-30 w-66 -translate-x-1/2 rounded-2xl bg-control p-2.5 shadow-2xl">
      <div className="flex items-center justify-between">
        <button type="button" aria-label={t('month.previousYear')} disabled={year <= 1900} onClick={() => setYear(year - 1)} className={`${ROUND} enabled:hover:bg-selected`}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <span aria-live="polite" className="text-[17px] font-bold tabular-nums">
          {year}
        </span>
        <button type="button" aria-label={t('month.nextYear')} disabled={year >= lastYear} onClick={() => setYear(year + 1)} className={`${ROUND} enabled:hover:bg-selected`}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1">
        {Array.from({ length: 12 }, (_, index) => {
          const value = `${year}-${String(index + 1).padStart(2, '0')}`
          const on = value === month
          return (
            <button
              key={value}
              ref={on ? chosen : undefined}
              type="button"
              aria-label={monthTitle(value, i18n.language)}
              aria-pressed={on}
              disabled={value > latest}
              onClick={() => onPick(value)}
              className={`h-11 rounded-lg text-[15px] font-semibold disabled:opacity-35 ${on ? 'bg-ink text-bg' : 'enabled:hover:bg-selected'}`}
            >
              {capitalized(short.format(monthDate(value))).replace('.', '')}
            </button>
          )
        })}
      </div>
    </div>
  )
}
