import { useTranslation } from 'react-i18next'
import type { CalendarDay, CalendarTitle } from '../../app/calendar'
import { mediaColor } from '../media'
import { Dot } from './Dot'

const KINDS = ['movie', 'tv', 'anime', 'game'] as const

type Props = {
  /** A grade está mostrando pontos, e não capas. */
  dots: boolean
  days: Map<string, CalendarDay>
  titles: Map<number, CalendarTitle>
}

/** O que as marcas querem dizer: a cor sozinha não diz nada. */
export function Legend({ dots, days, titles }: Props) {
  const { t } = useTranslation()
  const waiting = [...days.values()].reduce((sum, day) => sum + day.releases.filter((release) => !release.seen).length, 0)
  const present = new Set([...titles.values()].map((title) => title.media_type as string))
  const others = [...present].some((type) => !(KINDS as readonly string[]).includes(type))

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-quiet">
      {dots ? (
        <>
          {KINDS.filter((kind) => present.has(kind)).map((kind) => (
            <span key={kind} className="flex items-center gap-1.5">
              <Dot color={mediaColor(kind)} />
              {t(`calendar.kind.${kind}`)}
            </span>
          ))}
          {others && (
            <span className="flex items-center gap-1.5">
              <Dot color={mediaColor('other')} />
              {t('calendar.kind.other')}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Dot color="var(--color-soft)" hollow />
            {t('calendar.legend.unseenShort')}
          </span>
        </>
      ) : (
        <>
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-4 w-3 rounded-sm bg-selected" />
            {t('calendar.legend.done')}
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-4 w-3 rounded-sm border-2 border-dashed border-soft" />
            {t('calendar.legend.unseen')}
          </span>
        </>
      )}
      {waiting > 0 && <span className="ml-auto">{t('calendar.unseenCount', { count: waiting })}</span>}
    </div>
  )
}
