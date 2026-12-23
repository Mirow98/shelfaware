import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatMinutes } from '../../app/record'
import type { TitleInfo } from '../../app/titleData'

type Times = NonNullable<TitleInfo['time_to_beat']>
const PACES = ['story', 'normal', 'complete'] as const

/** As horas jogadas contra o tempo que o jogo costuma levar. */
export function TimeToBeat({ times, played, accent }: { times: Times; played: number | null; accent: string }) {
  const { t } = useTranslation()
  const longest = Math.max(...PACES.map((pace) => times[pace] ?? 0), 1)
  // São estimativas: horas cheias bastam.
  const hours = (minutes: number) => formatMinutes(minutes < 60 ? minutes : Math.round(minutes / 60) * 60, t)
  const share = (minutes: number) => `${Math.min(minutes / longest, 1) * 100}%`

  return (
    <section aria-labelledby="time-to-beat" className="flex max-w-3xl flex-col gap-3">
      <h2 id="time-to-beat" className="flex items-center gap-2.5 text-lg font-bold">
        <Clock size={20} aria-hidden="true" />
        {t('title.timeToBeat')}
      </h2>
      <dl className="flex flex-col gap-3 md:gap-2.5">
        {PACES.map((pace) => {
          const total = times[pace]
          if (!total) return null
          const left = played === null ? null : total - played
          return (
            <div key={pace} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[11rem_1fr_12rem]">
              <dt className="text-sm">{t(`title.pace.${pace}`)}</dt>
              <div aria-hidden="true" className="relative order-3 col-span-2 h-6 rounded bg-panel md:order-none md:col-span-1">
                <div className="absolute inset-y-0 left-0 rounded bg-selected" style={{ width: share(total) }} />
                {!!played && (
                  <div
                    className="absolute inset-y-0 left-0 rounded"
                    style={{ width: share(Math.min(played, total)), background: accent }}
                  />
                )}
              </div>
              <dd className="text-right text-sm md:text-left">
                <span className="font-semibold">{hours(total)}</span>
                {left !== null && !!played && (
                  <span className="text-quiet"> {left > 0 ? t('title.stillLeft', { time: hours(left) }) : t('title.passed')}</span>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}
