import { Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CalendarDay, CalendarTitle } from '../../app/calendar'
import { useElementWidth } from '../../app/useElementWidth'
import type { Show } from '../../routes/calendar-search'
import { monthTitle } from '../home/month'
import { parseDay } from '../home/releaseDays'
import { mediaColor } from '../media'
import { gridDays, marksOf, unseen, visible, type Mark } from './calendarDays'
import { longDay, pillText } from './calendarText'
import { Dot } from './Dot'
import { Legend } from './Legend'
import { MiniCover } from './MiniCover'

// Abaixo disto as capas não cabem nas sete colunas: cada título vira um ponto.
const COVERS_FROM = 560
const COVERS = 3
const DOTS = 4
// Quantos nomes o leitor de tela ouve antes de "e mais N".
const NAMED = 3

type Props = {
  month: string
  today: string
  weekStart: 'monday' | 'sunday'
  days: Map<string, CalendarDay>
  titles: Map<number, CalendarTitle>
  show: Show | undefined
  selected: string
  onSelect: (date: string) => void
}

/** O mês em seis semanas; cada dia se escolhe e diz o que há nele. */
export function MonthGrid({ month, today, weekStart, days, titles, show, selected, onSelect }: Props) {
  const { t, i18n } = useTranslation()
  const [ref, width] = useElementWidth()
  const dates = gridDays(month, weekStart)
  const covers = width >= COVERS_FROM
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: covers ? 'short' : 'narrow' })

  const name = (date: string, marks: Mark[], goals: CalendarDay['goals']) => {
    const named = marks.slice(0, NAMED).map((mark) => {
      const { title } = titles.get(mark.title)!
      return unseen(mark) ? t('calendar.unseenName', { title }) : title
    })
    if (marks.length > NAMED) named.push(t('calendar.andMore', { count: marks.length - NAMED }))
    named.unshift(...goals.map((goal) => `${t('calendar.goalEnd')}: ${goal.name}`))
    const day = longDay(date, today, i18n.language)
    return named.length ? `${day}: ${named.join('; ')}` : day
  }

  return (
    <div ref={ref} role="group" aria-label={t('calendar.monthOf', { month: monthTitle(month, i18n.language) })}>
      <div aria-hidden="true" className="mb-1 grid grid-cols-7 gap-1 text-center text-[13px] font-semibold text-quiet">
        {dates.slice(0, 7).map((date) => (
          <span key={date} className="capitalize">
            {weekday.format(parseDay(date)).replace('.', '')}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {dates.map((date) => {
          const number = Number(date.slice(8))
          const height = covers ? 'h-28' : 'h-[46px]'
          if (!date.startsWith(month)) {
            return (
              <div key={date} aria-hidden="true" className={`${height} rounded-lg p-1 text-[13px] text-quiet opacity-40`}>
                <span className={`grid size-5 place-items-center ${covers ? '' : 'mx-auto'}`}>{number}</span>
              </div>
            )
          }
          const content = visible(days.get(date), show)
          const marks = marksOf(content)
          const ends = content.goals.length
          const isToday = date === today
          return (
            <button
              key={date}
              type="button"
              aria-label={name(date, marks, content.goals)}
              aria-pressed={date === selected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => onSelect(date)}
              className={`flex min-w-0 flex-col gap-1 overflow-hidden rounded-lg bg-panel p-1 hover:bg-control aria-pressed:bg-control aria-pressed:ring-2 aria-pressed:ring-ink ${height} ${covers ? 'items-stretch' : 'items-center'}`}
            >
              <span className="flex min-w-0 items-center gap-1">
                <span
                  className={`grid size-5 flex-none place-items-center rounded-full text-[13px] font-semibold tabular-nums ${isToday ? 'bg-ink text-sidebar' : ''}`}
                >
                  {number}
                </span>
                {ends > 0 && <Flag data-testid="goal-end" size={covers ? 14 : 10} aria-hidden="true" className="flex-none" fill="currentColor" />}
                {ends > 0 && covers && <span className="truncate text-[11px] font-semibold">{content.goals[0].name}</span>}
              </span>
              {covers ? <Covers marks={marks} titles={titles} /> : <Dots marks={marks} titles={titles} />}
            </button>
          )
        })}
      </div>
      <Legend dots={!covers} days={days} titles={titles} />
    </div>
  )
}

type Marks = { marks: Mark[]; titles: Map<number, CalendarTitle> }

/** Até três capas; com mais, duas e quantas faltam. */
function Covers({ marks, titles }: Marks) {
  const { t } = useTranslation()
  const shown = marks.length > COVERS ? marks.slice(0, COVERS - 1) : marks

  return (
    <span className="flex min-h-0 flex-1 items-end gap-0.5">
      {shown.map((mark) => {
        const title = titles.get(mark.title)!
        const pill = pillText(title.media_type, mark, t)
        return (
          <span key={`${mark.done ? 'd' : 'r'}${mark.title}`} className="relative max-w-[42px] min-w-0 flex-1">
            <MiniCover title={title} dashed={unseen(mark)} />
            {pill && (
              <span className="absolute inset-x-0 bottom-0.5 mx-auto w-fit max-w-full truncate rounded bg-sidebar/90 px-1 text-[10px] leading-4 font-bold">
                {pill}
              </span>
            )}
          </span>
        )
      })}
      {marks.length > COVERS && (
        <span className="self-center text-xs font-bold text-soft">+{marks.length - shown.length}</span>
      )}
    </span>
  )
}

/** No celular: um ponto da cor da mídia por título, vazado se não foi visto. */
function Dots({ marks, titles }: Marks) {
  return (
    <span className="flex gap-0.5">
      {marks.slice(0, DOTS).map((mark) => {
        const color = mediaColor(titles.get(mark.title)!.media_type)
        return (
          <Dot key={`${mark.done ? 'd' : 'r'}${mark.title}`} color={color} hollow={unseen(mark)} />
        )
      })}
    </span>
  )
}
