import { useTranslation } from 'react-i18next'
import { useReleases } from '../../app/home'
import { daysBetween } from '../home/releaseDays'
import { whatComes } from '../releaseText'
import { face } from '../title'
import { longDay } from './calendarText'
import { MiniCover } from './MiniCover'

const SHOWN = 4

/** O próximo lançamento de cada título acompanhado; tocar leva ao dia dele. */
export function NextUp({ media, onPick }: { media: string; onPick: (date: string) => void }) {
  const { t, i18n } = useTranslation()
  const releases = useReleases(media)
  const data = releases.data
  if (!data) return null

  return (
    <section aria-label={t('calendar.nextUp')} className="flex flex-col gap-3 rounded-xl bg-panel p-4">
      <h2 className="text-lg leading-6 font-extrabold">{t('calendar.nextUp')}</h2>
      {data.results.length === 0 && <p className="text-soft">{t('releases.nothing')}</p>}
      <ul className="flex flex-col gap-1">
        {data.results.slice(0, SHOWN).map((release) => {
          const { date, season, number, part } = release
          const title = face(release.title)
          const what = whatComes(title.media_type, season, number, t)
          const days = daysBetween(data.today, date)
          return (
            <li key={title.id}>
              <button
                type="button"
                onClick={() => onPick(date)}
                className="flex w-full items-start gap-3 rounded-lg p-1.5 text-left hover:bg-control"
              >
                <MiniCover title={title} className="w-10 flex-none" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-1 font-bold break-words">{title.title}</span>
                  <span className="block text-sm text-soft">{part ? `${part} · ${what}` : what}</span>
                  <span className="block text-[13px] text-quiet">{longDay(date, data.today, i18n.language)}</span>
                </span>
                <span className="flex-none text-[13px] font-semibold text-soft">
                  {days <= 0
                    ? t('releases.today')
                    : days === 1
                      ? t('releases.tomorrow')
                      : t('releases.inDays', { count: days })}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
