import { CalendarDays, Clock, History, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { formatMinutes } from '../../app/record'
import type { TitleData, TitleInfo } from '../../app/titleData'
import type { Title } from '../title'

type Props = { title: Title; data: TitleData; info?: TitleInfo; accent: string }

/** O avanço em relação ao todo, quando dá para saber o todo. */
export function ProgressSummary({ title, data, info, accent }: Props) {
  const { t } = useTranslation()
  const numbers = data.numbers!
  const kind = title.media_type

  let label = ''
  let note = ''
  let share: number | null = null
  if (kind === 'movie') {
    if (!numbers.times) return null
    label = t('title.seenTimes', { count: numbers.times })
    note = title.status === 'Completed' ? t('title.complete') : ''
    share = title.status === 'Completed' ? 1 : null
  } else if (kind === 'game') {
    label = t('title.played', { time: formatMinutes(numbers.watched, t) || t('card.minutes', { n: 0 }) })
    const total = info?.time_to_beat?.normal
    if (total) {
      share = numbers.watched / total
      const left = total - numbers.watched
      note = left > 0 ? t('title.toBeat', { time: formatMinutes(left, t) }) : t('title.pastAverage')
    }
  } else {
    const total = info?.episodes
    label = total ? t('title.episodesOf', { n: numbers.watched, total }) : t('title.episodes', { count: numbers.watched })
    if (total) {
      share = numbers.watched / total
      const left = total - numbers.watched
      note = left > 0 ? t('title.left', { count: left }) : t('title.complete')
    }
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="flex flex-wrap justify-between gap-x-3 gap-y-1">
        <span className="font-semibold">{label}</span>
        <span className="text-soft">{note}</span>
      </p>
      {share !== null && (
        // O texto acima já diz o mesmo: a barra é só a figura.
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-black/40">
          <div className="h-full rounded-full" style={{ width: `${Math.min(share, 1) * 100}%`, background: accent }} />
        </div>
      )}
    </div>
  )
}

/** Quando começou, quando foi a última vez e quanto tempo levou. */
export function NumberRows({ title, data, info }: Omit<Props, 'accent'>) {
  const { t, i18n } = useTranslation()
  const numbers = data.numbers!
  const kind = title.media_type
  const rows: [LucideIcon, string, string][] = []

  if (numbers.first) {
    const label = kind === 'movie' ? 'title.firstTime' : 'title.startedOn'
    rows.push([CalendarDays, t(label), formatDay(numbers.first, i18n.language)])
  }
  if (numbers.last && !(kind === 'movie' && numbers.last === numbers.first)) {
    const label = kind === 'game' ? 'title.lastPlayed' : 'title.lastSeen'
    rows.push([History, t(label), formatDay(numbers.last, i18n.language)])
  }
  if (kind === 'game') {
    if (numbers.this_week) rows.push([Clock, t('title.thisWeek'), formatMinutes(numbers.this_week, t)])
  } else if (info?.runtime_minutes && numbers.consumed) {
    const time = formatMinutes(numbers.consumed * info.runtime_minutes, t)
    // Em série e anime é a média vezes os episódios: aproximado.
    rows.push([Clock, t('title.timeSpent'), kind === 'movie' ? time : t('title.about', { time })])
  }

  if (!rows.length) return null
  return (
    <dl className="flex flex-col gap-2 text-sm">
      {rows.map(([Icon, label, value]) => (
        <div key={label} className="flex items-center gap-2.5">
          <dt className="flex min-w-0 flex-1 items-center gap-2.5 text-soft">
            <Icon size={16} aria-hidden="true" className="flex-none" />
            {label}
          </dt>
          <dd className="text-right font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
