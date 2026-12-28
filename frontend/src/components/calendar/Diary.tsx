import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMarkRelease, type CalendarTitle } from '../../app/calendar'
import { capitalized, formatMinutes } from '../home/month'
import { dayKey, parseDay } from '../home/releaseDays'
import { dayMinutes, type DiaryDay } from './calendarDays'
import { longDay } from './calendarText'
import { DoneRow, List, ReleaseRow, Row } from './DayPanel'
import { GoalEnds } from './GoalEnds'

// Com mais que isto, o que entrou na fila num dia vira uma linha só.
const ADDED = 5

type Props = { days: DiaryDay[]; today: string; titles: Map<number, CalendarTitle> }

/** O mês em lista: só os dias com algo, do mais novo ao mais antigo. */
export function Diary({ days, today, titles }: Props) {
  return (
    <div className="flex flex-col gap-6">
      {days.map((day) => (
        <Day key={day.date} day={day} today={today} titles={titles} />
      ))}
    </div>
  )
}

function Day({ day, today, titles }: { day: DiaryDay; today: string; titles: Map<number, CalendarTitle> }) {
  const { t, i18n } = useTranslation()
  const { mark, pending, dialog } = useMarkRelease()
  const { date, done, releases, goals, added } = day
  const moment = parseDay(date)
  const weekday = (length: 'long' | 'short') =>
    new Intl.DateTimeFormat(i18n.language, { weekday: length }).format(moment)
  const yesterday = parseDay(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const name =
    date === today
      ? t('releases.today')
      : date === dayKey(yesterday)
        ? t('calendar.yesterday')
        : capitalized(weekday('long'))
  const total = dayMinutes(done)
  const rows = [
    ...releases.map((release) => {
      const title = titles.get(release.title)!
      return (
        <ReleaseRow
          key={`r${release.title}-${release.season}-${release.number}`}
          title={title}
          release={release}
          pending={pending}
          onMark={() => mark(title, release)}
        />
      )
    }),
    ...done.map((one) => <DoneRow key={`d${one.title}`} title={titles.get(one.title)!} done={one} />),
    ...(added.length > ADDED
      ? [<Added key="added" items={added} titles={titles} />]
      : added.map((id) => <Row key={`a${id}`} title={titles.get(id)!} what={t('calendar.added')} />)),
  ]

  return (
    <section aria-label={longDay(date, today, i18n.language)} className="flex gap-3 sm:gap-4">
      <div aria-hidden="true" className="w-11 flex-none text-center">
        <p className="text-[26px] leading-8 font-extrabold tabular-nums [font-stretch:82%]">{moment.getDate()}</p>
        <p className="text-[13px] text-quiet capitalize">{weekday('short').replace('.', '')}</p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-xl bg-panel p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-extrabold">{name}</h2>
          {total > 0 && <span className="text-[13px] font-semibold text-quiet tabular-nums">{formatMinutes(total, t)}</span>}
        </div>
        {goals.length > 0 && <GoalEnds goals={goals} />}
        <List>{rows}</List>
        {dialog}
      </div>
    </section>
  )
}

/** Uma linha que abre os títulos que entraram na fila. */
function Added({ items, titles }: { items: number[]; titles: Map<number, CalendarTitle> }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <li className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-control px-3 text-left text-sm font-semibold hover:bg-selected"
      >
        {t('calendar.addedMany', { count: items.length })}
        <ChevronDown size={16} aria-hidden="true" className={`flex-none ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <List>
          {items.map((id) => (
            <Row key={id} title={titles.get(id)!} what={t('calendar.added')} />
          ))}
        </List>
      )}
    </li>
  )
}
