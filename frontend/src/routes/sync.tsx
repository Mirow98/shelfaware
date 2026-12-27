// "Sincronização": os serviços, as dúvidas e as importações feitas.
import { useEffect, useRef } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../app/format'
import { useNotify } from '../app/notify'
import { useFollowImports, useImports } from '../app/imports'
import { serviceName, useBatch, useBatches, useFollow, working, type Batch } from '../app/sync'
import { Notice } from '../components/states'
import { History } from '../components/sync/History'
import { LetterboxdChoices } from '../components/sync/LetterboxdChoices'
import { Scheduled } from '../components/sync/Scheduled'
import { CARD, HEADING, PRIMARY } from '../components/sync/shared'
import { Review } from '../components/sync/Review'
import { ServiceGrid } from '../components/sync/ServiceGrid'
import { sourceName } from '../components/sync/services'
import { Progress, Summary } from '../components/sync/Summary'
import { TitleList } from '../components/sync/TitleList'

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
          {batch.data.service === 'letterboxd' && batch.data.stage === 'preview' && (
            <LetterboxdChoices batch={batch.data.id} />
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

/** A volta de um login: diz como terminou e limpa o endereço. */
function useLoginReturn() {
  const { login, via } = useSearch({ strict: false })
  const { t } = useTranslation()
  const notify = useNotify()
  const navigate = useNavigate()
  const said = useRef(false)

  useEffect(() => {
    if (!login || !via || said.current) return
    said.current = true
    notify(t(`sync.import.returned.${login}`, { name: sourceName(t, via) }))
    void navigate({ to: '/sincronizacao', search: {}, replace: true })
  })
}

export function Sync() {
  const { batch: chosen, service } = useSearch({ strict: false })
  useLoginReturn()
  const batches = useBatches()
  useFollow(batches.data)
  const imports = useImports()
  useFollowImports(imports.data)

  if (chosen !== undefined) return <Import key={chosen} id={chosen} />

  const current = batches.data?.find((batch) => working(batch) || batch.stage === 'preview')
  const schedules = imports.data?.schedules ?? []
  const results = imports.data?.results ?? []
  return (
    <div className={OVERVIEW}>
      {current && <Current batch={current} />}
      <ServiceGrid open={service} />
      <Review />
      {batches.isError && <Failed retry={() => void batches.refetch()} />}
      {imports.isError && <Failed retry={() => void imports.refetch()} />}
      {schedules.length > 0 && <Scheduled schedules={schedules} />}
      {(!!batches.data?.length || results.length > 0) && <History batches={batches.data ?? []} results={results} />}
    </div>
  )
}
