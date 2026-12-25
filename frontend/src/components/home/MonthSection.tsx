import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { ArrowUpRight, BarChart3, ChevronRight, History, Star } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMonth, type Month, type MonthNumbers } from '../../app/home'
import { useMedia } from '../../app/media'
import { DASHBOARD } from '../../app/sections'
import { useDelayed } from '../../app/useDelayed'
import { useMediaQuery } from '../../app/useMediaQuery'
import { SectionFrame, type SectionSize } from '../shelf/SectionFrame'
import { Notice } from '../states'
import { formatScore } from '../title'
import {
  amountText,
  COUNTED,
  daysIn,
  formatMinutes,
  longestDay,
  monthDate,
  monthName,
  monthTitle,
  percentages,
  shiftMonth,
  TIMED,
  totalsOf,
  wholeHours,
  type Total,
} from './month'
import { MonthChart, type ChartDay } from './MonthChart'
import { CARD, MonthNumberCard, type NumberCard } from './MonthNumbers'
import { MonthPicker } from './MonthPicker'

// Os meses e os lugares são fixos: trocar de mês ou de mídia não move a página.
const PADDING = 40 // em volta do quadro, com a prateleira de baixo
const GAP = 16
const FOOTER = 48
const CHART = 168
const NAV = 52
const ONE_ROW = CARD + FOOTER
const TWO_ROWS = 2 * CARD + 8 + FOOTER
// Números ao lado do gráfico, números em uma linha acima dele, ou em duas.
const SIDE_BY_SIDE = 800
const FOUR_ACROSS = 600
// A partir daqui o seletor de mês cabe no cabeçalho.
const HEADER_NAV = '(min-width: 1024px)'

function panelHeight(width: number): number {
  if (width >= SIDE_BY_SIDE) return PADDING + Math.max(TWO_ROWS, CHART)
  return PADDING + (width >= FOUR_ACROSS ? ONE_ROW : TWO_ROWS) + GAP + CHART
}

/** O dia de hoje no navegador, até o servidor dizer o dele. */
function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function MonthSection({ types }: { types: string[] }) {
  const { t } = useTranslation()
  const { media } = useMedia()
  const [picked, setPicked] = useState<string | null>(null)
  const month = useMonth(picked, media)
  const data = month.data
  const current = (data?.today ?? localToday()).slice(0, 7)
  const shown = picked ?? current
  const inHeader = useMediaQuery(HEADER_NAV)
  const slow = useDelayed(!data && !month.isError)

  const pick = (value: string) => setPicked(value === current ? null : value)
  const nav = (
    <div className="flex items-center justify-center gap-1 xl:gap-3">
      {shown !== current && (
        <button
          type="button"
          aria-label={t('month.current')}
          title={t('month.current')}
          onClick={() => setPicked(null)}
          className="flex h-10 min-w-10 flex-none items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-soft hover:bg-control xl:px-3"
        >
          <History size={16} aria-hidden="true" />
          <span className="max-xl:hidden">{t('month.current')}</span>
        </button>
      )}
      <MonthPicker month={shown} current={current} onPick={pick} />
    </div>
  )

  const content = (size: SectionSize, height: number | undefined) => {
    const body = () => {
      if (!data && month.isError) {
        return (
          <div role="alert" className="grid h-full">
            <Notice message={t('month.error')}>
              <button type="button" onClick={() => void month.refetch()} className="h-11 rounded-lg bg-control px-4 font-semibold">
                {t('common.retry')}
              </button>
            </Notice>
          </div>
        )
      }
      if (!data) {
        return slow ? (
          <div role="status" className="h-full animate-pulse rounded-lg bg-panel">
            <span className="sr-only">{t('common.loading')}</span>
          </div>
        ) : null
      }
      // Outra mídia ou outro mês: o destaque e o dia apontado não valem mais.
      return <Panel key={`${data.month}-${media}`} data={data} media={media} types={types} width={size.sized} />
    }
    if (!size.measured) return null
    return (
      <div className="flex flex-col gap-3">
        {!inHeader && nav}
        <div
          className={month.isPlaceholderData ? 'opacity-60' : ''}
          style={{ height: height === undefined ? undefined : height - (inHeader ? 0 : NAV) }}
        >
          {body()}
        </div>
      </div>
    )
  }

  return (
    <SectionFrame
      label={t('home.month')}
      icon={<BarChart3 size={20} aria-hidden="true" />}
      busy={!data && !month.isError}
      height={(size) => panelHeight(size.sized) + (inHeader ? 0 : NAV)}
      action={
        <>
          {inHeader && nav}
          <Link
            to={DASHBOARD.path}
            aria-label={t('month.dashboard')}
            title={t('month.dashboard')}
            className="flex h-10 min-w-10 flex-none items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-soft hover:bg-control xl:pr-2.5 xl:pl-3.5"
          >
            <span className="max-xl:hidden">{t('month.dashboard')}</span>
            <ChevronRight size={16} aria-hidden="true" className="max-xl:hidden" />
            {/* Sem o nome, uma seta para o lado pareceria a do próximo mês. */}
            <ArrowUpRight size={18} aria-hidden="true" className="xl:hidden" />
          </Link>
        </>
      }
    >
      {content}
    </SectionFrame>
  )
}

type PanelProps = { data: Month; media: string; types: string[]; width: number }

function Panel({ data, media, types, width }: PanelProps) {
  const { t, i18n } = useTranslation()
  const [highlight, setHighlight] = useState<string | null>(null)
  const month = data.month.slice(0, 7)
  const wide = width >= SIDE_BY_SIDE
  // No celular o nome do mês anterior não cabe inteiro nos números.
  const before = monthName(shiftMonth(month, -1), i18n.language, width < FOUR_ACROSS ? 'short' : 'long')
  const frame = 'h-full rounded-t-md border-b-8 border-board bg-panel px-2 py-4 md:px-4'

  if (data.current.days.length === 0) {
    return (
      <div className={`${frame} flex flex-col items-center justify-center gap-2 text-center`}>
        <p className="font-semibold">{t('month.empty', { month: monthTitle(month, i18n.language) })}</p>
        <p className="max-w-md text-sm text-quiet">{t('month.emptyWhy')}</p>
      </div>
    )
  }

  const totals = totalsOf(data.current)
  const earlier = totalsOf(data.previous)
  const all = media === 'all'
  const timed = all ? TIMED.filter((type) => types.includes(type) || totals[type]) : TIMED.filter((type) => type === media)
  const cards = all
    ? compared(timed, totals, earlier, before, highlight, setHighlight, t)
    : alone(media, data, totals, earlier, before, i18n.language, t)

  const score = data.current.score
  const previousScore = data.previous.score
  const also = all ? COUNTED.filter((type) => totals[type]).map((type) => amountText(type, totals[type].amount, t)) : []
  const notes = [
    also.length > 0 && t('month.also', { list: also.join(' · ') }),
    data.current.missing > 0 && t('month.missing', { count: data.current.missing }),
  ].filter(Boolean)

  const focused = all ? highlight : null
  const days = chartDays(data, timed, t, i18n.language)
  const total = timed.reduce((sum, type) => sum + (totals[type]?.minutes ?? 0), 0)
  const recorded = data.current.days.length
  const title = focused
    ? t('month.chart.focused', { media: t(`media.${focused}`).toLocaleLowerCase() })
    : t(all ? 'month.chart.byDayByMedia' : 'month.chart.byDay')
  const legend = focused
    ? t('month.chart.inMonth', { time: formatMinutes(totals[focused]?.minutes ?? 0, t) })
    : t('month.chart.longest', { time: formatMinutes(longestDay(data.current), t) })

  return (
    <div className={`${frame} flex ${wide ? 'flex-row items-center gap-8' : 'flex-col gap-4'}`}>
      <div className={wide ? 'w-96 flex-none' : ''}>
        <ul
          aria-label={t('month.numbers')}
          className={`grid gap-2 ${!wide && width >= FOUR_ACROSS ? 'grid-cols-4' : 'grid-cols-2'}`}
          style={{ minHeight: !wide && width >= FOUR_ACROSS ? CARD : 2 * CARD + 8 }}
        >
          {cards.map((card) => (
            <li key={card.key} className="min-w-0">
              <MonthNumberCard card={card} large={wide && all} />
            </li>
          ))}
        </ul>
        <div className="mt-2 h-10 text-sm leading-5 text-quiet">
          <p className="flex h-5 items-center gap-1.5">
            {score !== null && (
              <>
                <Star size={14} aria-hidden="true" className="flex-none" />
                <span className="min-w-0 truncate">
                  <strong className="text-ink">{t('month.score', { score: formatScore(score, i18n.language) })}</strong>
                  {previousScore !== null && ` · ${t('month.in', { value: formatScore(previousScore, i18n.language), month: before })}`}
                </span>
              </>
            )}
          </p>
          <p className="h-5 truncate" title={notes.join(' · ')}>
            {notes.join(' · ')}
          </p>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        {timed.length === 0 ? (
          <p className="grid place-items-center text-center text-sm text-quiet" style={{ height: CHART }}>
            {t('month.chart.untimed', { media: t(`media.${media}`) })}
          </p>
        ) : (
          <MonthChart
            title={title}
            legend={legend}
            summary={t('month.chart.summary', {
              month: monthTitle(month, i18n.language),
              count: recorded,
              time: formatMinutes(total, t),
            })}
            days={days}
            today={data.today}
            // Um dia de pouca coisa não enche a barra.
            scale={Math.max(240, longestDay(data.current))}
            focused={focused}
          />
        )}
      </div>
    </div>
  )
}

/** "Todas": um número por mídia, que também destaca a mídia no gráfico. */
function compared(
  timed: string[],
  totals: Record<string, Total>,
  earlier: Record<string, Total>,
  before: string,
  highlight: string | null,
  setHighlight: (type: string | null) => void,
  t: TFunction,
): NumberCard[] {
  const shares = percentages(timed.map((type) => totals[type]?.minutes ?? 0))
  return timed.map((type, index) => {
    const text = amountText(type, totals[type]?.amount ?? 0, t)
    const share = t('month.share', { percent: shares[index] })
    const previous = earlier[type]?.amount ?? 0
    const value = type === 'game' ? wholeHours(previous, t) : previous
    const on = highlight === type
    return {
      key: type,
      media: type,
      text,
      share,
      before: t('month.in', { value, month: before }),
      pick: {
        on,
        label: `${text}, ${share}, ${t('month.in', { value, month: before })}. ${t(on ? 'month.highlighted' : 'month.highlight')}`,
        toggle: () => setHighlight(on ? null : type),
      },
    }
  })
}

/** Uma mídia só: quanto, em quanto tempo, em quantos dias e com que nota. */
function alone(
  media: string,
  data: Month,
  totals: Record<string, Total>,
  earlier: Record<string, Total>,
  before: string,
  language: string,
  t: TFunction,
): NumberCard[] {
  const number = (key: string, of: (numbers: MonthNumbers, total: Total) => [string, string]): NumberCard => {
    const [text] = of(data.current, totals[media] ?? { amount: 0, minutes: 0 })
    const [, value] = of(data.previous, earlier[media] ?? { amount: 0, minutes: 0 })
    return { key, media, text, before: t('month.in', { value, month: before }) }
  }
  const days = number('days', ({ days }) => [
    t(`month.days.${TIMED.includes(media) ? media : 'other'}`, { count: days.length }),
    String(days.length),
  ])
  const score: NumberCard = {
    key: 'score',
    media,
    text:
      data.current.score === null
        ? t('month.noScore')
        : t('month.score', { score: formatScore(data.current.score, language) }),
    before: t('month.in', {
      value: data.previous.score === null ? t('month.noScore').toLocaleLowerCase() : formatScore(data.previous.score, language),
      month: before,
    }),
  }
  const amount = number('amount', (_, total) => [
    amountText(media, total.amount, t),
    media === 'game' ? wholeHours(total.amount, t) : String(total.amount),
  ])
  if (media === 'game') {
    const longest = number('longest', (numbers) => {
      const time = formatMinutes(longestDay(numbers), t)
      return [t('month.longest', { time }), time]
    })
    return [amount, days, longest, score]
  }
  if (!TIMED.includes(media)) return [amount, days, score]
  const time = number('time', (_, total) => [formatMinutes(total.minutes, t), formatMinutes(total.minutes, t)])
  return [amount, time, days, score]
}

/** Cada dia do mês com o que o gráfico desenha e o que se lê dele. */
function chartDays(data: Month, timed: string[], t: TFunction, language: string): ChartDay[] {
  const month = data.month.slice(0, 7)
  const found = new Map(data.current.days.map((day) => [day.day, day.parts]))
  const todayDay = data.today.startsWith(month) ? Number(data.today.slice(8)) : null
  const named = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' })

  return Array.from({ length: daysIn(month) }, (_, index) => {
    const day = index + 1
    const parts = found.get(day) ?? []
    const future = todayDay !== null && day > todayDay
    const today = day === todayDay
    const inChart = parts.filter((part) => timed.includes(part.media_type))
    const sum = inChart.reduce((total, part) => total + part.minutes, 0)
    const several = inChart.filter((part) => part.minutes > 0).length > 1

    const said = parts.map((part) => {
      const name = t(`media.${part.media_type}`)
      if (!TIMED.includes(part.media_type)) return amountText(part.media_type, part.amount, t)
      if (!part.minutes) return t('month.chart.unknown', { media: name })
      const share = several ? ` (${Math.round((part.minutes / sum) * 100)}%)` : ''
      return `${name} ${formatMinutes(part.minutes, t)}${share}`
    })
    const what = future ? t('month.chart.future') : said.join(', ') || t('month.chart.nothing')
    // "hoje" toma o lugar dos números vizinhos, para não se atropelarem.
    const marked = [1, 8, 15, 22, 29].includes(day) && (todayDay === null || Math.abs(day - todayDay) > 2)

    return {
      date: `${month}-${String(day).padStart(2, '0')}`,
      text: `${named.format(monthDate(month, day))}: ${what}`,
      label: today ? t('month.chart.today') : marked ? String(day) : '',
      segments: timed.flatMap((type) =>
        inChart.filter((part) => part.media_type === type).map((part) => ({ type, minutes: part.minutes })),
      ),
      future,
      today,
    }
  })
}
