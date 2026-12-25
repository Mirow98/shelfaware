import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useLibraryStatus } from '../../app/dashboard'
import { useDelayed } from '../../app/useDelayed'
import type { Status } from '../../routes/library-search'
import { formatMinutes } from '../home/month'
import { STATUS_ICONS } from '../title/statusIcons'
import { byMedia, sum, totalTime } from './numbers'
import { Panel } from './Panel'

/** Os títulos por situação, como estão hoje, e o tempo para zerar os planejados. */
export function LibraryPanel({ media }: { media: string }) {
  const { t, i18n } = useTranslation()
  const library = useLibraryStatus(media)
  const data = library.data
  const slow = useDelayed(!data && !library.isError)
  const columns = byMedia(data?.media ?? [])
  const statuses = columns[0]?.statuses.map((one) => one.status) ?? []
  const countOf = (column: (typeof columns)[number], status: string) =>
    column.statuses.find((one) => one.status === status)?.count ?? 0
  const backlog = data?.backlog
  const cell = 'border-b border-board px-1 py-2'
  const number = `${cell} text-right tabular-nums`
  // Sem nada da mídia na biblioteca não há o que dizer.
  if (data && !columns.length) return null

  return (
    <Panel
      title={t('dashboard.library.title')}
      aside={<span className="text-[13px] text-quiet">{t('dashboard.library.today')}</span>}
      className="flex-[1_1_440px]"
    >
      {!data ? (
        library.isError ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            {t('dashboard.error')}
            <button type="button" onClick={() => void library.refetch()} className="h-10 rounded-lg bg-control px-4 font-semibold">
              {t('common.retry')}
            </button>
          </div>
        ) : (
          slow && (
            <div role="status" className="mt-3 h-60 animate-pulse rounded-lg bg-control">
              <span className="sr-only">{t('common.loading')}</span>
            </div>
          )
        )
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[13px] xl:text-sm">
              <thead>
                <tr className="text-quiet">
                  <th scope="col" className={`${cell} text-left`}>
                    {t('dashboard.library.status')}
                  </th>
                  {columns.map((column) => (
                    <th key={column.media_type} scope="col" className={number}>
                      {t(column.media_type === 'boardgame' ? 'media.boardgameShort' : `media.${column.media_type}`)}
                    </th>
                  ))}
                  {columns.length > 1 && (
                    <th scope="col" className={number}>
                      {t('dashboard.total')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {statuses.map((status) => {
                  const Icon = STATUS_ICONS[status as Status]
                  return (
                    <tr key={status}>
                      <th scope="row" className={`${cell} text-left font-semibold`}>
                        <Link
                          to="/biblioteca"
                          search={{ status: [status as Status] }}
                          className="inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap underline-offset-4 hover:underline"
                        >
                          <Icon size={14} aria-hidden="true" className="flex-none max-lg:hidden" />
                          {t(`status.${status}`, { context: columns.length === 1 ? columns[0].media_type : media })}
                        </Link>
                      </th>
                      {columns.map((column) => (
                        <td key={column.media_type} className={number}>
                          {countOf(column, status)}
                        </td>
                      ))}
                      {columns.length > 1 && (
                        <td className={`${number} font-bold`}>{sum(columns.map((column) => countOf(column, status)))}</td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {backlog && backlog.planned > 0 && (
            <div className="mt-4">
              <p className="text-[13px] text-quiet">{t('dashboard.backlog.title', { count: backlog.planned })}</p>
              {backlog.known > 0 ? (
                <>
                  <p className="mt-0.5 text-[28px] leading-[34px] font-bold">
                    {backlog.minutes < 60
                      ? formatMinutes(backlog.minutes, t)
                      : t('dashboard.backlog.about', totalTime(backlog.minutes, i18n.language, t))}
                  </p>
                  <p className="text-[13px] text-soft">
                    {backlog.known < backlog.planned
                      ? t('dashboard.backlog.partly', { known: backlog.known, total: backlog.planned })
                      : t('dashboard.backlog.all')}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-soft">{t('dashboard.backlog.unknown')}</p>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  )
}
