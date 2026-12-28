import { useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useCalendar, type Calendar, type CalendarDay, type CalendarTitle } from '../app/calendar'
import { useMedia } from '../app/media'
import { useDelayed } from '../app/useDelayed'
import { diaryDays, visible } from '../components/calendar/calendarDays'
import { DayPanel } from '../components/calendar/DayPanel'
import { Diary } from '../components/calendar/Diary'
import { MonthGrid } from '../components/calendar/MonthGrid'
import { NextUp } from '../components/calendar/NextUp'
import { Toolbar } from '../components/calendar/Toolbar'
import { monthTitle } from '../components/home/month'
import { Notice } from '../components/states'
import { parseCalendarSearch, type CalendarSearch } from './calendar-search'

export function CalendarPage() {
  const { t } = useTranslation()
  const { media } = useMedia()
  const navigate = useNavigate()
  const search = parseCalendarSearch(useSearch({ strict: false }))
  const calendar = useCalendar(search.mes ?? null, media)
  const data = calendar.data
  const slow = useDelayed(!data && !calendar.isError)

  const update = (change: Partial<CalendarSearch>) =>
    void navigate({
      to: '/calendario',
      search: (previous) => ({ ...previous, ...change }),
      replace: true,
      resetScroll: false,
    })

  if (!data) {
    return (
      <div className="px-3 py-4 md:px-7">
        {calendar.isError ? (
          <Notice role="alert" message={t('calendar.error')}>
            <button
              type="button"
              onClick={() => void calendar.refetch()}
              className="flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar"
            >
              {t('common.retry')}
            </button>
          </Notice>
        ) : (
          slow && (
            <div role="status" className="h-[44rem] animate-pulse rounded-xl bg-panel">
              <span className="sr-only">{t('common.loading')}</span>
            </div>
          )
        )}
      </div>
    )
  }

  return (
    <Month
      data={data}
      media={media}
      search={search}
      update={update}
      stale={calendar.isPlaceholderData}
    />
  )
}

type Props = {
  data: Calendar
  media: string
  search: CalendarSearch
  update: (change: Partial<CalendarSearch>) => void
  /** Ainda é o mês anterior na tela. */
  stale: boolean
}

function Month({ data, media, search, update, stale }: Props) {
  const { t, i18n } = useTranslation()
  const current = data.today.slice(0, 7)
  const shown = data.month.slice(0, 7)
  const days = new Map<string, CalendarDay>(data.days.map((day) => [day.date, day]))
  const titles = new Map<number, CalendarTitle>(data.titles.map((title) => [title.id, title]))
  const show = search.mostrar
  const diary = search.vista === 'diario'
  const listed = diary ? diaryDays(data.days, show) : []

  const has = (day: CalendarDay) => {
    const { done, releases, goals } = visible(day, show)
    return done.length + releases.length + goals.length > 0
  }
  // Sem escolha: hoje no mês corrente, nos outros o primeiro dia com algo.
  const selected = search.dia?.startsWith(shown)
    ? search.dia
    : shown === current
      ? data.today
      : (data.days.find(has)?.date ?? `${shown}-01`)

  // Escolher o mês corrente deixa o endereço limpo.
  const toMonth = (month: string) => (month === current ? undefined : month)
  const pickDay = (date: string) =>
    update({
      mes: toMonth(date.slice(0, 7)),
      // Um dia escolhido se vê na grade.
      vista: undefined,
      dia: date,
      // Um lançamento escolhido não pode ficar escondido pelo filtro.
      ...(show === 'vi' && date > data.today && { mostrar: undefined }),
    })

  return (
    <div className="flex flex-col gap-4 px-3 py-4 md:px-7">
      <Toolbar
        month={search.mes ?? current}
        current={current}
        view={search.vista}
        show={show}
        feedUrl={data.feed_url}
        onMonth={(month) => update({ mes: toMonth(month), dia: undefined })}
        onToday={() => update({ mes: undefined, dia: undefined })}
        onShow={(mostrar) => update({ mostrar })}
        onView={(vista) => update({ vista })}
      />
      <div className="flex flex-wrap items-start gap-5">
        {diary ? (
          <div aria-busy={stale} className={`max-w-[760px] min-w-0 flex-[999_1_560px] ${stale ? 'opacity-60' : ''}`}>
            {listed.length ? (
              <Diary key={`${shown}-${show}-${media}`} days={listed} today={data.today} titles={titles} />
            ) : (
              <Notice message={t('calendar.emptyMonth', { month: monthTitle(shown, i18n.language) })} />
            )}
          </div>
        ) : (
          <div aria-busy={stale} className={`min-w-0 flex-[999_1_640px] ${stale ? 'opacity-60' : ''}`}>
            <MonthGrid
              month={shown}
              today={data.today}
              weekStart={data.week_start}
              days={days}
              titles={titles}
              show={show}
              selected={selected}
              onSelect={(date) => update({ dia: date })}
            />
          </div>
        )}
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          {!diary && (
            <DayPanel
              key={`${selected}-${show}-${media}`}
              date={selected}
              today={data.today}
              content={visible(days.get(selected), show)}
              titles={titles}
            />
          )}
          <NextUp media={media} onPick={pickDay} />
        </div>
      </div>
    </div>
  )
}
