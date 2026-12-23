import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { Release } from '../../app/home'
import { CoverLink } from '../CoverLink'
import { MediaIcon } from '../icons'
import { coverColors } from '../media'
import { Poster } from '../Poster'
import { daysBetween, parseDay } from './releaseDays'

function whatComes({ title, season, number }: Release, t: TFunction): string {
  if (title.media_type === 'movie') return t('releases.premiere')
  if (number === null) return t('releases.release')
  switch (title.media_type) {
    case 'tv':
      return t('releases.episodeOfSeason', { season, number })
    case 'anime':
      return t('releases.episode', { number })
    case 'manga':
      return t('releases.chapter', { number })
    case 'comic':
      return t('releases.issue', { number })
    default:
      return t('releases.release')
  }
}

function howLong(days: number, t: TFunction): string {
  if (days <= 0) return t('releases.today')
  return days === 1 ? t('releases.tomorrow') : t('releases.inDays', { count: days })
}

/** O lançamento escolhido: a capa, o que sai, quando e quanto falta. */
export function ReleasePanel({ release, today, height }: { release: Release; today: string; height: number }) {
  const { t, i18n } = useTranslation()
  const { title, date, time } = release
  const { background, text } = coverColors(title)
  const day = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    // O ano só quando não é o corrente.
    year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  }).format(parseDay(date))
  const hour = time && new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(new Date(time))

  return (
    <article
      className="flex min-w-0 gap-3 overflow-hidden rounded-t-md p-3 sm:gap-4 sm:p-4"
      style={{ background, color: text, height }}
    >
      <CoverLink item={title} className="w-24 flex-none self-start sm:w-32">
        <Poster title={title} bare />
      </CoverLink>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex items-start gap-2 text-sm font-semibold">
          <MediaIcon type={title.media_type} size={16} className="mt-0.5 flex-none" />
          <span className="line-clamp-2">{whatComes(release, t)}</span>
        </p>
        <h3 className="mt-1.5 line-clamp-2 text-2xl leading-7 font-extrabold [font-stretch:82%]">{title.title}</h3>
        <div className="min-h-2 flex-1" />
        <p className="text-base leading-6 font-bold first-letter:uppercase">
          {day}
          {hour && ` · ${hour}`}
        </p>
        <p className="text-[15px] leading-6 opacity-85">{howLong(daysBetween(today, date), t)}</p>
        <CoverLink
          item={title}
          label={t('releases.openOf', { title: title.title })}
          className="mt-2 flex h-11 flex-none items-center self-start rounded-lg bg-ink px-4 text-[15px] font-bold text-sidebar"
        >
          {t('releases.open')}
        </CoverLink>
      </div>
    </article>
  )
}
