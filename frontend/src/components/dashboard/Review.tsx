import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Dashboard } from '../../app/dashboard'
import { formatScore } from '../title'
import { HoursChart } from './HoursChart'
import { change, columnsOf, highlights, longTime, totalTime } from './numbers'
import { Panel } from './Panel'

/** O que se conta em cada caso, na ordem em que aparece; o que é zero sai. */
const COUNTS: Record<string, string[]> = {
  all: ['movies', 'episodes', 'games_finished', 'chapters', 'pages', 'issues', 'plays'],
  movie: ['movies', 'days'],
  tv: ['episodes', 'series_finished'],
  anime: ['episodes', 'anime_finished'],
  game: ['games_played', 'games_finished'],
  manga: ['chapters'],
  book: ['pages'],
  comic: ['issues'],
  boardgame: ['plays'],
}

/** A retrospectiva: o tempo, o que se consumiu e quando. */
export function Review({ data, media }: { data: Dashboard; media: string }) {
  const { t, i18n } = useTranslation()
  const everything = data.period === 'all'
  const columns = columnsOf(data.chart, i18n.language)
  const time = totalTime(data.minutes, i18n.language, t)
  const difference = change(data.minutes, data.previous_minutes)
  const { leader, fullest } = highlights(data.media_minutes, columns)
  const counts = (COUNTS[media] ?? []).flatMap((key) => {
    const count = data.counts[key as keyof Dashboard['counts']]
    return count ? [{ key, count }] : []
  })
  const year = Number(data.period)
  const Arrow = (difference ?? 0) < 0 ? ArrowDown : ArrowUp

  return (
    <Panel title={everything ? t('dashboard.everythingTitle') : t('dashboard.yearTitle', { year })}>
      <div className="mt-4 flex flex-wrap gap-8">
        <div className="max-w-sm min-w-0 flex-[1_1_260px]">
          <p className="text-[56px] leading-[64px] font-extrabold tracking-tight md:text-[64px] md:leading-[70px]">
            {time.value} <span className="text-[22px] font-bold tracking-normal">{time.unit}</span>
          </p>
          {difference !== null && (
            <p className="mt-1 flex items-start gap-1.5 text-[15px] leading-5 font-semibold">
              <Arrow size={16} aria-hidden="true" className="mt-0.5 flex-none" />
              {t(year === Number(data.today.slice(0, 4)) ? 'dashboard.sameSpan' : 'dashboard.wholeYear', {
                percent: `${difference > 0 ? '+' : ''}${difference}%`,
                year: year - 1,
              })}
            </p>
          )}
          {(leader || fullest) && (
            <p className="mt-2 text-sm leading-5 text-soft">
              {media === 'all' &&
                leader &&
                `${t(`dashboard.leader.${leader.media_type}`, { time: longTime(leader.minutes, i18n.language, t) })} `}
              {fullest &&
                t(everything ? 'dashboard.fullestYear' : 'dashboard.fullestMonth', {
                  name: fullest.said,
                })}
            </p>
          )}
          <ul className="mt-4 grid grid-cols-2 gap-3.5">
            {counts.map(({ key, count }) => (
              <li key={key}>
                <p className="text-[28px] leading-8 font-bold">{new Intl.NumberFormat(i18n.language).format(count)}</p>
                <p className="text-[13px] text-quiet">{t(`dashboard.counts.${key}`, { count })}</p>
              </li>
            ))}
            {data.ratings.average !== null && (
              <li>
                <p className="text-[28px] leading-8 font-bold">{formatScore(data.ratings.average, i18n.language)}</p>
                <p className="text-[13px] text-quiet">{t('dashboard.counts.score')}</p>
              </li>
            )}
          </ul>
          {data.missing > 0 && <p className="mt-3 text-[13px] text-quiet">{t('dashboard.missing', { count: data.missing })}</p>}
        </div>
        <div className="min-w-0 flex-[999_1_480px]">
          {columns.some((column) => column.total) ? (
            <HoursChart title={t(everything ? 'dashboard.byYear' : 'dashboard.byMonth')} columns={columns} />
          ) : (
            // Só há o que se conta, ou nada tem data: um gráfico vazio não diz nada.
            <p className="py-4 text-sm text-quiet">{t('dashboard.noChart')}</p>
          )}
          {data.undated_minutes > 0 && (
            <p className="text-[13px] text-quiet">
              {t('dashboard.undated', { time: longTime(data.undated_minutes, i18n.language, t) })}
            </p>
          )}
        </div>
      </div>
    </Panel>
  )
}
