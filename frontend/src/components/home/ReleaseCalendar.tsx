import { useTranslation } from 'react-i18next'
import type { Release, Releases } from '../../app/home'
import { coverColors } from '../media'
import { face } from '../title'
import { dayKey, fourWeeks } from './releaseDays'

type Props = {
  data: Releases
  selected: Release | undefined
  onSelect: (release: Release) => void
}

const CELL = 'grid h-[65px] w-full place-items-center rounded-md text-[15px] tabular-nums'

/** Quatro semanas, com os dias de lançamento nas cores do título. */
export function ReleaseCalendar({ data, selected, onSelect }: Props) {
  const { i18n, t } = useTranslation()
  const days = fourWeeks(data.today, data.week_start)
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })
  const full = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' })

  return (
    <div className="grid grid-cols-7 gap-1">
      {days.slice(0, 7).map((day) => (
        <span key={day.getDay()} aria-hidden="true" className="text-center text-[13px] leading-6 text-quiet">
          {weekday.format(day).replace('.', '')}
        </span>
      ))}
      {days.map((day) => {
        const key = dayKey(day)
        const today = key === data.today
        const releases = data.results.filter((release) => release.date === key)

        if (releases.length === 0) {
          return (
            <span
              key={key}
              aria-hidden={today ? undefined : true}
              aria-label={today ? `${t('releases.today')}, ${full.format(day)}` : undefined}
              role={today ? 'img' : undefined}
              className={`${CELL} ${key < data.today ? 'text-quiet/50' : 'text-quiet'} ${today ? 'outline-2 -outline-offset-2 outline-ink/50' : ''}`}
            >
              {day.getDate()}
            </span>
          )
        }

        // Vários no mesmo dia: cada toque passa ao seguinte.
        const at = releases.findIndex((release) => release.title.id === selected?.title.id)
        const shown = releases[Math.max(at, 0)]
        const { background, accent, text } = coverColors(face(shown.title))
        const names = releases.map((release) => face(release.title).title).join(', ')
        return (
          <button
            key={key}
            type="button"
            aria-pressed={at >= 0}
            aria-label={`${full.format(day)}: ${names}`}
            title={names}
            onClick={() => onSelect(releases[(at + 1) % releases.length])}
            className={`${CELL} font-bold outline-ink aria-pressed:outline-2 ${today ? 'outline-2' : ''}`}
            style={{ background, color: text, boxShadow: `inset 0 -4px 0 ${accent}` }}
          >
            {day.getDate()}
          </button>
        )
      })}
    </div>
  )
}
