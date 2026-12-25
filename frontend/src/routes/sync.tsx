// "Sincronização": os serviços, as dúvidas e as importações feitas.
import { useState } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../app/format'
import { serviceName, useBatch, useBatches, useErase, useFollow, working, type Batch } from '../app/sync'
import { Notice } from '../components/states'
import { CARD, HEADING, PRIMARY, SECONDARY } from '../components/sync/shared'
import { Review } from '../components/sync/Review'
import { ServiceGrid } from '../components/sync/ServiceGrid'
import { Progress, Summary } from '../components/sync/Summary'
import { TitleList } from '../components/sync/TitleList'
import { ConfirmDialog } from '../components/ui/confirm'

const PAGE = 'mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 py-4 md:px-7'
// A grade dos serviços pede mais largura que uma importação.
const OVERVIEW = 'mx-auto flex w-full max-w-5xl flex-col gap-4 px-3 py-4 md:px-7'

/** "Importação de 5 jan", e de onde, quando é o teste da extensão. */
function useImportName() {
  const { t, i18n } = useTranslation()
  return (batch: Batch) =>
    [
      t('sync.importOf', { day: formatDay(batch.created_at, i18n.language) }),
      batch.service === 'trial' && serviceName(t, batch.service),
    ]
      .filter(Boolean)
      .join(' · ')
}

function Failed({ retry }: { retry: () => void }) {
  const { t } = useTranslation()
  return (
    <Notice role="alert" message={t('sync.error')}>
      <button type="button" onClick={retry} className={PRIMARY}>
        {t('common.retry')}
      </button>
    </Notice>
  )
}

function Import({ id }: { id: number }) {
  const { t } = useTranslation()
  const name = useImportName()
  const batch = useBatch(id)
  const changing = batch.data?.titles.filter((title) => title.status_change).length ?? 0

  return (
    <div className={PAGE}>
      <Link to="/sincronizacao" search={{}} className="flex h-11 items-center gap-1 self-start text-sm font-semibold">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('sync.all')}
      </Link>
      {batch.data ? (
        <>
          <h2 className={HEADING}>{name(batch.data)}</h2>
          {batch.data.origin === 'extension' && batch.data.service === 'netflix' && (
            <p className="text-sm text-quiet">{t('sync.netflixProgress')}</p>
          )}
          <Summary batch={batch.data} changing={changing} />
          <TitleList batch={batch.data} />
        </>
      ) : batch.isError ? (
        <Failed retry={() => void batch.refetch()} />
      ) : (
        <p className="text-quiet">{t('common.loading')}</p>
      )}
    </div>
  )
}

/** A importação que pede atenção: em andamento ou esperando conferência. */
function Current({ batch }: { batch: Batch }) {
  const { t } = useTranslation()
  return (
    <section className={`${CARD} flex flex-col gap-3`}>
      {working(batch) ? <Progress batch={batch} /> : <p className="font-bold">{t(`sync.stage.${batch.stage}`)}</p>}
      <Link
        to="/sincronizacao"
        search={{ batch: batch.id }}
        className={`${PRIMARY} flex items-center self-start`}
      >
        {t(batch.stage === 'preview' ? 'sync.check' : 'sync.follow')}
      </Link>
    </section>
  )
}

function History({ batches }: { batches: Batch[] }) {
  const { t } = useTranslation()
  const name = useImportName()
  const erase = useErase()
  const [asking, setAsking] = useState(false)

  return (
    <section aria-labelledby="sync-history" className={`${CARD} flex flex-col gap-2`}>
      <h2 id="sync-history" className={HEADING}>
        {t('sync.history')}
      </h2>
      <ul className="flex flex-col divide-y divide-board">
        {batches.map((batch) => (
          <li key={batch.id}>
            <Link
              to="/sincronizacao"
              search={{ batch: batch.id }}
              className="flex min-h-11 flex-wrap items-center gap-x-3 py-2 text-sm hover:underline"
            >
              <span className="min-w-0 flex-1 font-semibold">{name(batch)}</span>
              <span className="text-quiet">
                {t(`sync.stage.${batch.stage}`)}
                {batch.counts.recorded > 0 && ` · ${t('sync.short.recorded')}: ${batch.counts.recorded}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={erase.isPending}
        onClick={() => setAsking(true)}
        className={`${SECONDARY} mt-2 self-start`}
      >
        {t('sync.erase')}
      </button>
      <ConfirmDialog
        open={asking}
        title={t('sync.eraseAsk')}
        description={t('sync.eraseHint')}
        confirm={t('sync.erase')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => erase.mutate()}
        onClose={() => setAsking(false)}
      />
    </section>
  )
}

export function Sync() {
  const { batch: chosen, service } = useSearch({ strict: false })
  const batches = useBatches()
  useFollow(batches.data)

  if (chosen !== undefined) return <Import key={chosen} id={chosen} />

  const current = batches.data?.find((batch) => working(batch) || batch.stage === 'preview')
  return (
    <div className={OVERVIEW}>
      {current && <Current batch={current} />}
      <ServiceGrid open={service} />
      <Review />
      {batches.isError && <Failed retry={() => void batches.refetch()} />}
      {!!batches.data?.length && <History batches={batches.data} />}
    </div>
  )
}
