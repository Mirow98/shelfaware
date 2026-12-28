import { Check, Star } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useMarkRelease, type CalendarDone, type CalendarRelease, type CalendarTitle } from '../../app/calendar'
import { CoverLink } from '../CoverLink'
import { formatMinutes } from '../home/month'
import { MediaIcon } from '../icons'
import { mediaColor } from '../media'
import { whatComes } from '../releaseText'
import { formatScore } from '../title'
import { dayMinutes, type Content } from './calendarDays'
import { doneText, longDay } from './calendarText'
import { GoalEnds } from './GoalEnds'
import { MiniCover } from './MiniCover'

// Um dia de importação pode ter centenas de títulos.
const FIRST = 10

type Props = {
  date: string
  today: string
  content: Content
  titles: Map<number, CalendarTitle>
}

/** O dia escolhido: o que sai nele e o que se viu ou jogou. */
export function DayPanel({ date, today, content, titles }: Props) {
  const { t, i18n } = useTranslation()
  const { mark, pending, dialog } = useMarkRelease()
  const { done, releases, goals } = content
  const total = dayMinutes(done)
  const day = longDay(date, today, i18n.language)
  const heading =
    date === today
      ? t('calendar.todayOf', {
          day: new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }).format(
            new Date(`${date}T12:00`),
          ),
        })
      : day

  return (
    <section aria-label={heading} className="flex flex-col gap-3 rounded-xl bg-panel p-4">
      <h2 className="text-lg leading-6 font-extrabold">{heading}</h2>
      {goals.length > 0 && <GoalEnds goals={goals} />}
      {!done.length && !releases.length && !goals.length && (
        <p className="text-soft">{t(date > today ? 'calendar.emptyFuture' : 'calendar.emptyPast')}</p>
      )}
      {releases.length > 0 && (
        <List label={t('calendar.releases')}>
          {releases.map((release) => {
            const title = titles.get(release.title)!
            return (
              <ReleaseRow
                key={`${release.title}-${release.season}-${release.number}`}
                title={title}
                release={release}
                pending={pending}
                onMark={() => mark(title, release)}
              />
            )
          })}
        </List>
      )}
      {done.length > 0 && (
        <List label={t('calendar.done')} total={total ? formatMinutes(total, t) : undefined}>
          {done.map((one) => (
            <DoneRow key={one.title} title={titles.get(one.title)!} done={one} />
          ))}
        </List>
      )}
      {dialog}
    </section>
  )
}

/** Dez linhas; o resto abre no mesmo lugar. */
export function List({ label, total, children }: { label?: string; total?: string; children: ReactNode[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <div className="flex items-baseline justify-between gap-3 text-[13px] font-semibold text-quiet">
          <h3>{label}</h3>
          {total && <span className="tabular-nums">{total}</span>}
        </div>
      )}
      <ul className="flex flex-col gap-3">{all ? children : children.slice(0, FIRST)}</ul>
      {!all && children.length > FIRST && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="h-10 self-start rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected"
        >
          {t('calendar.seeAll', { count: children.length })}
        </button>
      )}
    </div>
  )
}

type RowProps = {
  title: CalendarTitle
  what: string
  dashed?: boolean
  /** Embaixo do que foi: a duração, o horário, se terminou. */
  meta?: string
  score?: number | null
  children?: ReactNode
}

/** Uma linha do dia: a capa, o título que abre a página dele e o que houve. */
export function Row({ title, what, dashed, meta, score, children }: RowProps) {
  const { t, i18n } = useTranslation()

  return (
    <li className="flex items-start gap-3">
      <MiniCover title={title} dashed={dashed} className="w-11 flex-none" />
      <div className="min-w-0 flex-1">
        <CoverLink item={title} className="line-clamp-2 font-bold break-words hover:underline">
          {title.title}
        </CoverLink>
        <p className="flex items-start gap-1.5 text-sm text-soft">
          <MediaIcon type={title.media_type} size={14} className="mt-0.5 flex-none" style={{ color: mediaColor(title.media_type) }} />
          <span>{what}</span>
        </p>
        {meta && <p className="text-[13px] text-quiet">{meta}</p>}
        {children}
      </div>
      {score != null && (
        <span className="flex flex-none items-center gap-1 text-sm font-semibold">
          <Star size={14} aria-hidden="true" fill="currentColor" />
          <span className="sr-only">{t('calendar.score', { score: formatScore(score, i18n.language) })}</span>
          <span aria-hidden="true">{formatScore(score, i18n.language)}</span>
        </span>
      )}
    </li>
  )
}

export function DoneRow({ title, done }: { title: CalendarTitle; done: CalendarDone }) {
  const { t } = useTranslation()
  const meta = [
    done.minutes ? formatMinutes(done.minutes, t) : null,
    // Um filme visto está sempre terminado: não precisa dizer.
    done.finished && title.media_type !== 'movie' ? t('calendar.finished') : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return <Row title={title} what={doneText(title.media_type, done, t)} meta={meta} score={done.score} />
}

type ReleaseProps = {
  title: CalendarTitle
  release: CalendarRelease
  pending?: boolean
  onMark: () => void
}

export function ReleaseRow({ title, release, pending, onMark }: ReleaseProps) {
  const { t, i18n } = useTranslation()
  const what = whatComes(title.media_type, release.season, release.number, t)
  const hour =
    release.time &&
    new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(new Date(release.time))
  const meta = [hour, release.seen ? t('calendar.seen') : null].filter(Boolean).join(' · ')

  return (
    <Row title={title} what={what} meta={meta} dashed={!release.seen}>
      {release.can_mark && (
        <button
          type="button"
          disabled={pending}
          onClick={onMark}
          aria-label={t('calendar.markOf', { title: title.title, what })}
          className="mt-1.5 flex min-h-10 items-center gap-2 rounded-lg bg-ink px-3 text-sm font-bold text-sidebar disabled:opacity-60"
        >
          <Check size={16} aria-hidden="true" />
          {t('calendar.mark')}
        </button>
      )}
    </Row>
  )
}
