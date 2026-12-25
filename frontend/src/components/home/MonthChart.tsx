import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { daySearch, useOpenDay } from '../../app/openDay'
import { mediaColor } from '../media'

export type ChartDay = {
  /** "2026-12-08" */
  date: string
  /** O que se lê do dia: data, tempo e parte de cada mídia. */
  text: string
  /** Embaixo da barra: "8", "hoje" ou nada. */
  label: string
  segments: { type: string; minutes: number }[]
  future: boolean
  today: boolean
}

type Props = {
  title: string
  legend: string
  /** Para quem não vê o gráfico: o resumo do mês. */
  summary: string
  days: ChartDay[]
  today: string
  /** Minutos que uma barra cheia representa. */
  scale: number
  focused: string | null
}

export const BARS = 100

/** Barras empilhadas por dia; o dia apontado ou focado é lido por extenso, e abre no Calendário. */
export function MonthChart({ title, legend, summary, days, today, scale, focused }: Props) {
  const { t } = useTranslation()
  const { touch, watch, open } = useOpenDay(today)
  const hint = useId()
  const [at, setAt] = useState<number | null>(null)
  // A única barra no caminho do Tab; as setas andam entre elas.
  const [stop, setStop] = useState<number | null>(null)
  const tabbed = Math.min(stop ?? Math.max(0, days.findIndex((day) => day.today)), days.length - 1)
  const shown = at === null ? null : days[at]

  const keys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: days.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const bars = event.currentTarget.parentElement!.children
    ;(bars[Math.max(0, Math.min(to, days.length - 1))] as HTMLElement).focus()
  }

  // Com o dedo, barras estreitas se percorrem arrastando.
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width) return
    const index = Math.floor(((event.clientX - box.left) / box.width) * days.length)
    setAt(Math.max(0, Math.min(index, days.length - 1)))
  }

  return (
    <div>
      {/* Duas linhas reservadas: o dia lido não empurra as barras. */}
      <div className="h-10 text-[13px] leading-5">
        {shown && touch ? (
          <Link to="/calendario" search={daySearch(shown.date, today)} className="flex h-10 items-center gap-2 font-semibold">
            <span className="line-clamp-2 min-w-0 flex-1 underline underline-offset-2">{shown.text}</span>
            <ChevronRight size={18} aria-hidden="true" className="flex-none" />
          </Link>
        ) : shown ? (
          <p className="line-clamp-2 font-semibold">{shown.text}</p>
        ) : (
          <p className="flex justify-between gap-3">
            <span className="min-w-0 truncate font-semibold">{title}</span>
            <span className="flex-none text-quiet">{legend}</span>
          </p>
        )}
      </div>
      <div
        role="group"
        aria-label={summary}
        aria-describedby={hint}
        {...watch}
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setAt(null)
        }}
        className="mt-2 flex touch-pan-y items-end gap-px sm:gap-0.5"
        style={{ height: BARS }}
      >
        {days.map((day, index) => (
          <button
            key={index}
            type="button"
            aria-label={day.text}
            tabIndex={index === tabbed ? 0 : -1}
            onFocus={() => {
              setAt(index)
              setStop(index)
            }}
            // No toque, o dia lido fica: é ele que se toca em seguida.
            onBlur={() => !touch && setAt(null)}
            onClick={() => open(day.date)}
            onKeyDown={(event) => keys(event, index)}
            className={`flex h-full min-w-0 flex-1 flex-col-reverse gap-0.5 rounded-t-sm ${at === index ? 'bg-control' : ''} ${day.future ? 'opacity-40' : ''}`}
          >
            <Bar day={day} scale={scale} focused={focused} />
          </button>
        ))}
      </div>
      <p id={hint} hidden>
        {t('calendar.openDay')}
      </p>
      <div aria-hidden="true" className="flex h-5 items-end gap-px text-xs text-quiet sm:gap-0.5">
        {days.map((day, index) => (
          <span key={index} className={`flex min-w-0 flex-1 justify-center whitespace-nowrap ${day.today ? 'font-bold text-ink' : ''}`}>
            {day.label}
          </span>
        ))}
      </div>
    </div>
  )
}

function Bar({ day, scale, focused }: { day: ChartDay; scale: number; focused: string | null }) {
  const parts = day.segments.filter((segment) => segment.minutes > 0)
  if (parts.length === 0) {
    return <span className={`h-[3px] w-full ${day.today ? 'bg-ink' : 'bg-board'}`} />
  }
  // A mídia em destaque desce para a base, onde os dias se comparam.
  const ordered = focused ? [...parts].sort((a, b) => Number(b.type === focused) - Number(a.type === focused)) : parts
  return ordered.map((segment, index) => (
    <span
      key={segment.type}
      data-media={segment.type}
      className={`w-full flex-none ${index === ordered.length - 1 ? 'rounded-t-sm' : ''}`}
      style={{
        height: Math.max(3, Math.round((segment.minutes / scale) * BARS) - 2),
        backgroundColor: !focused || segment.type === focused ? mediaColor(segment.type) : 'var(--color-selected)',
      }}
    />
  ))
}
