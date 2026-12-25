import { Link } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Dashboard } from '../../app/dashboard'
import { daySearch, useOpenDay } from '../../app/openDay'
import { useMediaQuery } from '../../app/useMediaQuery'
import { capitalized, formatMinutes, monthDate } from '../home/month'
import { levelOf, RAMP, weekdayName, weekdayOrder, weeksOf } from './habitDays'
import { Panel } from './Panel'

const PHONE = '(max-width: 767px)'
const PHONE_WEEKS = 19
/** A largura de uma coluna da grade com o espaço até a próxima. */
const WEEK = 15

type Habit = Dashboard['habit']

/** O hábito do ano: a grade de dias, as sequências e o dia da semana. */
export function HabitPanel({ habit, today, weekStart }: { habit: Habit; today: string; weekStart: 'monday' | 'sunday' }) {
  const { t, i18n } = useTranslation()
  const current = habit.year === Number(today.slice(0, 4))
  const short = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })
  const dated = (key: string) => short.format(monthDate(key.slice(0, 7), Number(key.slice(8))))
  const span = (run: Habit['current']) =>
    run.length > 1
      ? t('dashboard.habit.span', { start: dated(run.start!), end: dated(run.end!) })
      : run.length
        ? dated(run.start!)
        : ''
  const days = (count: number) => t('dashboard.habit.days', { count })
  const busiest = habit.weekdays.indexOf(Math.max(...habit.weekdays))
  const stats = [
    {
      name: t(current ? 'dashboard.habit.current' : 'dashboard.habit.atEnd'),
      value: days(habit.current.length),
      note: habit.current.length
        ? span(habit.current)
        : habit.last_length
          ? t('dashboard.habit.last', { days: days(habit.last_length) })
          : '',
    },
    { name: t('dashboard.habit.longest'), value: days(habit.longest.length), note: span(habit.longest) },
    {
      name: t('dashboard.habit.recorded'),
      value: t('dashboard.habit.of', { count: habit.days.length, total: habit.elapsed }),
      note: t('dashboard.habit.share', { percent: habit.elapsed ? Math.round((habit.days.length / habit.elapsed) * 100) : 0 }),
    },
    {
      name: t('dashboard.habit.busiest'),
      value: habit.weekdays[busiest] ? capitalized(weekdayName(busiest, i18n.language)) : '–',
      note: habit.weekdays[busiest]
        ? t('dashboard.habit.average', { time: formatMinutes(habit.weekdays[busiest], t) })
        : '',
    },
  ]

  return (
    <Panel title={t('dashboard.habit.title', { year: habit.year })}>
      <ul className="mt-3 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {stats.map((stat) => (
          <li key={stat.name}>
            <p className="text-[13px] text-quiet">{stat.name}</p>
            <p className="mt-0.5 text-xl leading-7 font-bold md:text-2xl">{stat.value}</p>
            <p className="text-[13px] text-soft">{stat.note}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-7">
        <Grid key={habit.year} habit={habit} today={today} weekStart={weekStart} />
        <div className="min-w-[200px] flex-[1_1_220px] pt-3">
          <h3 className="mb-2 text-[15px] font-bold">{t('dashboard.habit.byWeekday')}</h3>
          <ul>
            {weekdayOrder(weekStart).map((index) => (
              <li key={index} className="flex h-[22px] items-center gap-2.5 text-[13px]">
                <span aria-hidden="true" className="w-7 flex-none text-soft">
                  {weekdayName(index, i18n.language, 'short')}
                </span>
                <span className="sr-only">{weekdayName(index, i18n.language)}:</span>
                <span aria-hidden="true" className="min-w-0 flex-1">
                  <span
                    className="block h-2.5 rounded-r bg-[#a3acc2]"
                    style={{ width: `${(habit.weekdays[index] / Math.max(1, habit.weekdays[busiest])) * 100}%` }}
                  />
                </span>
                <span className="w-20 flex-none text-right tabular-nums">{formatMinutes(habit.weekdays[index], t)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  )
}

function Grid({ habit, today, weekStart }: { habit: Habit; today: string; weekStart: 'monday' | 'sunday' }) {
  const { t, i18n } = useTranslation()
  const phone = useMediaQuery(PHONE)
  const { touch, watch, open } = useOpenDay(today)
  const hint = useId()
  const [read, setRead] = useState<string | null>(null)
  // Um dia só no caminho do Tab; as setas andam entre eles.
  const [stop, setStop] = useState(habit.end)
  const minutes = new Map(habit.days.map((day) => [day.date, day.minutes]))
  const all = weeksOf(habit.year, habit.end, weekStart)
  const last = all.findIndex((week) => week.days.includes(habit.end))
  const weeks = phone ? all.slice(Math.max(0, last + 1 - PHONE_WEEKS), last + 1) : all
  const shown = weeks.flatMap((week) => week.days).filter((day): day is string => day !== null)
  const tabbed = shown.includes(stop) ? stop : shown.at(-1)
  // Sem lugar para o ano todo, abre nas últimas semanas, não em janeiro.
  const shownEnd = weeks.findIndex((week) => week.days.includes(habit.end))
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = frame.current
    if (node) node.scrollLeft = (shownEnd + 1) * WEEK - node.clientWidth
  }, [shownEnd])

  const named = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' })
  const describe = (key: string) => {
    const spent = minutes.get(key)
    const what =
      spent === undefined
        ? t('dashboard.habit.nothing')
        : spent
          ? formatMinutes(spent, t)
          : t('dashboard.habit.unknown')
    return `${named.format(monthDate(key.slice(0, 7), Number(key.slice(8))))}: ${what}`
  }

  const keys = (event: KeyboardEvent<HTMLButtonElement>, day: string) => {
    const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key]
    if (by === undefined) return
    event.preventDefault()
    const to = shown[Math.max(0, Math.min(shown.indexOf(day) + by, shown.length - 1))]
    event.currentTarget.closest('[role="group"]')!.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus()
  }

  return (
    <div className="max-w-full min-w-0 flex-[0_1_auto]">
      <div ref={frame} className="overflow-x-auto p-0.5">
        <div role="group" aria-label={t('dashboard.habit.grid', { year: habit.year })} aria-describedby={hint} {...watch} className="flex w-max gap-[3px]">
          {weeks.map((week, column) => (
            <div key={column} className="flex w-3 flex-col gap-[3px]">
              <span aria-hidden="true" className="h-4 text-xs whitespace-nowrap text-quiet">
                {week.month &&
                  new Intl.DateTimeFormat(i18n.language, { month: 'short' }).format(monthDate(week.month)).replace('.', '')}
              </span>
              {week.days.map((day, row) =>
                day ? (
                  <button
                    key={day}
                    type="button"
                    data-day={day}
                    data-level={levelOf(minutes.get(day))}
                    aria-label={describe(day)}
                    title={describe(day)}
                    tabIndex={day === tabbed ? 0 : -1}
                    onPointerEnter={() => setRead(day)}
                    onClick={() => {
                      setRead(day)
                      open(day)
                    }}
                    onFocus={() => {
                      setRead(day)
                      setStop(day)
                    }}
                    onKeyDown={(event) => keys(event, day)}
                    className="size-3 rounded-[3px]"
                    style={{ background: RAMP[levelOf(minutes.get(day))] }}
                  />
                ) : (
                  <span key={row} className="size-3" />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[13px] text-soft">
        <span aria-live="polite">
          {!read || !shown.includes(read) ? (
            t('dashboard.habit.point')
          ) : touch ? (
            <Link to="/calendario" search={daySearch(read, today)} className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-2">
              {describe(read)}
            </Link>
          ) : (
            describe(read)
          )}
        </span>
        <span id={hint} hidden>
          {t('calendar.openDay')}
        </span>
        <span className="flex items-center gap-1" title={t('dashboard.habit.scale')}>
          {t('dashboard.habit.less')}
          {RAMP.map((color) => (
            <span key={color} aria-hidden="true" className="size-3 rounded-[3px]" style={{ background: color }} />
          ))}
          {t('dashboard.habit.more')}
        </span>
      </div>
    </div>
  )
}
