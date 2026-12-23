import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useScoreTitles, type Dashboard } from '../../app/dashboard'
import type { Period } from '../../routes/dashboard-search'
import { mediaColor } from '../media'
import { formatScore } from '../title'
import { Panel } from './Panel'
import { TitleStrip } from './TitleStrip'

type Props = { ratings: Dashboard['ratings']; period: Period | undefined; media: string }

/** A média e quantos títulos há em cada nota; uma barra abre os seus. */
export function Ratings({ ratings, period, media }: Props) {
  const { t, i18n } = useTranslation()
  const [picked, setPicked] = useState<number | null>(null)
  const opened = useScoreTitles(period, media, picked)
  const most = Math.max(1, ...ratings.scores.map((one) => one.count))
  const color = media === 'all' ? '#a3acc2' : mediaColor(media)

  return (
    <Panel title={t('dashboard.ratings')} className="flex-[1_1_440px]">
      {ratings.count === 0 || ratings.average === null ? (
        <p className="mt-3 text-sm text-quiet">{t('dashboard.noScores')}</p>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-2.5">
            <span className="text-4xl font-extrabold">{formatScore(ratings.average, i18n.language)}</span>
            <span className="text-sm text-quiet">{t('dashboard.averageOf', { count: ratings.count })}</span>
          </p>
          <div role="group" aria-label={t('dashboard.ratings')} className="mt-3 flex h-[150px] items-end border-b border-board">
            {ratings.scores.map(({ score, count }) => (
              <button
                key={score}
                type="button"
                aria-pressed={picked === score}
                aria-label={t('dashboard.scoreBar', { score, count })}
                title={t('dashboard.scoreBar', { score, count })}
                onClick={() => setPicked(picked === score ? null : score)}
                className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded text-xs text-soft hover:bg-control ${picked !== null && picked !== score ? 'opacity-40' : ''}`}
              >
                <span aria-hidden="true">{count || ''}</span>
                <span
                  aria-hidden="true"
                  className="block w-6 max-w-[80%] rounded-t"
                  style={{ height: (count / most) * 120, background: color }}
                />
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="mt-1 flex text-xs text-quiet">
            {ratings.scores.map(({ score }) => (
              <span key={score} className="min-w-0 flex-1 text-center">
                {score}
              </span>
            ))}
          </div>
          {/* A altura fica reservada: abrir uma nota não move a página. */}
          <div className="mt-4 min-h-[208px]" aria-live="polite">
            {picked === null ? (
              <p className="text-[13px] text-quiet">{t('dashboard.pickScore')}</p>
            ) : opened.data ? (
              <>
                <TitleStrip titles={opened.data.results} label={t('dashboard.withScore', { score: picked })} small />
                {opened.data.total > opened.data.results.length && (
                  <p className="text-[13px] text-quiet">
                    {t('dashboard.shownOf', { shown: opened.data.results.length, total: opened.data.total })}
                  </p>
                )}
              </>
            ) : opened.isError ? (
              <p role="alert" className="text-[13px] text-soft">
                {t('dashboard.error')}
              </p>
            ) : null}
          </div>
        </>
      )}
    </Panel>
  )
}
