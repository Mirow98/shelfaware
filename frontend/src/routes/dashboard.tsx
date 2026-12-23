import { useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useDashboard, type Dashboard } from '../app/dashboard'
import { useMedia } from '../app/media'
import { useDelayed } from '../app/useDelayed'
import { Genres } from '../components/dashboard/Genres'
import { HabitPanel } from '../components/dashboard/Habit'
import { LibraryPanel } from '../components/dashboard/Library'
import { Panel } from '../components/dashboard/Panel'
import { PeriodPicker } from '../components/dashboard/PeriodPicker'
import { Ratings } from '../components/dashboard/Ratings'
import { Review } from '../components/dashboard/Review'
import { TitleStrip } from '../components/dashboard/TitleStrip'
import { Notice } from '../components/states'
import { parseDashboardSearch, type Period } from './dashboard-search'

export function DashboardPage() {
  const { t } = useTranslation()
  const { media } = useMedia()
  const navigate = useNavigate()
  const { periodo } = parseDashboardSearch(useSearch({ strict: false }))
  const dashboard = useDashboard(periodo, media)
  const data = dashboard.data
  const slow = useDelayed(!data && !dashboard.isError)

  const pick = (period: Period | undefined) =>
    void navigate({ to: '/dashboard', search: { periodo: period }, replace: true, resetScroll: false })

  return (
    <div className="flex flex-col gap-5 px-3 py-4 md:px-7">
      {data && <PeriodPicker years={data.years} picked={periodo} onPick={pick} />}
      {data ? (
        <div aria-busy={dashboard.isPlaceholderData} className={`flex flex-col gap-5 ${dashboard.isPlaceholderData ? 'opacity-60' : ''}`}>
          {data.empty ? (
            <Notice message={t('dashboard.empty')} />
          ) : (
            // Outro período ou outra mídia: o que estava apontado ou aberto não vale mais.
            <Numbers key={`${data.period}-${media}`} data={data} media={media} />
          )}
        </div>
      ) : dashboard.isError ? (
        <Notice role="alert" message={t('dashboard.error')}>
          <button
            type="button"
            onClick={() => void dashboard.refetch()}
            className="flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar"
          >
            {t('common.retry')}
          </button>
        </Notice>
      ) : (
        slow && (
          <div role="status" className="h-96 animate-pulse rounded-xl bg-panel">
            <span className="sr-only">{t('common.loading')}</span>
          </div>
        )
      )}
      <div className="flex flex-wrap items-stretch gap-5">
        {data && !data.empty && (
          <Ratings key={`${data.period}-${media}`} ratings={data.ratings} period={periodo} media={media} />
        )}
        <LibraryPanel media={media} />
      </div>
    </div>
  )
}

function Numbers({ data, media }: { data: Dashboard; media: string }) {
  const { t } = useTranslation()
  const best = data.period === 'all' ? t('dashboard.bestEver') : t('dashboard.best', { year: data.period })

  return (
    <>
      <Review data={data} media={media} />
      {data.best.length > 0 && (
        <Panel title={best}>
          <div className="mt-3.5">
            <TitleStrip titles={data.best} label={best} />
          </div>
        </Panel>
      )}
      <HabitPanel habit={data.habit} today={data.today} weekStart={data.week_start} />
      <Genres genres={data.genres} missing={data.genres_missing} />
    </>
  )
}
