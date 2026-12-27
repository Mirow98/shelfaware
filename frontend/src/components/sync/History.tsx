// "Importações": as da Netflix, que abrem para conferir, e as do Yamtrack, com o
// que ele disse de cada uma.
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import type { ImportResult } from '../../app/imports'
import { serviceName, useErase, type Batch } from '../../app/sync'
import { ConfirmDialog } from '../ui/confirm'
import { sourceName } from './services'
import { CARD, HEADING, SECONDARY } from './shared'

const ROW = 'flex min-h-11 flex-wrap items-center gap-x-3 py-2 text-sm'

function BatchRow({ batch }: { batch: Batch }) {
  const { t, i18n } = useTranslation()
  return (
    <Link to="/sincronizacao" search={{ batch: batch.id }} className={`${ROW} hover:underline`}>
      <span className="min-w-0 flex-1 font-semibold">
        {serviceName(t, batch.service)} · {formatDay(batch.created_at, i18n.language)}
      </span>
      <span className="text-quiet">
        {t(`sync.stage.${batch.stage}`)}
        {batch.counts.recorded > 0 && ` · ${t('sync.short.recorded')}: ${batch.counts.recorded}`}
        {batch.counts.wanted > 0 && ` · ${t('sync.short.wanted')}: ${batch.counts.wanted}`}
      </span>
    </Link>
  )
}

/** Os textos são do Yamtrack, em inglês. */
function ResultRow({ result }: { result: ImportResult }) {
  const { t, i18n } = useTranslation()
  return (
    <div className={ROW}>
      <span className="min-w-0 flex-1 font-semibold">
        {sourceName(t, result.source)} · {formatDay(result.date, i18n.language)}
      </span>
      <span className="text-quiet">{t(`sync.import.state.${result.state}`)}</span>
      {result.summary && (
        <p lang="en" className="w-full break-words text-soft">
          {result.summary}
        </p>
      )}
      {result.warnings && (
        <details className="w-full">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
            {t('sync.import.warnings')}
          </summary>
          <p lang="en" className="max-h-60 overflow-y-auto whitespace-pre-line break-words text-soft">
            {result.warnings}
          </p>
        </details>
      )}
    </div>
  )
}

export function History({ batches, results }: { batches: Batch[]; results: ImportResult[] }) {
  const { t } = useTranslation()
  const erase = useErase()
  const [asking, setAsking] = useState(false)
  const rows = [
    ...batches.map((batch) => ({
      key: `batch-${batch.id}`,
      at: Date.parse(batch.created_at),
      row: <BatchRow batch={batch} />,
    })),
    ...results.map((result) => ({
      key: `result-${result.id}`,
      at: Date.parse(result.date),
      row: <ResultRow result={result} />,
    })),
  ].sort((one, other) => other.at - one.at)

  return (
    <section aria-labelledby="sync-history" className={`${CARD} flex flex-col gap-2`}>
      <h2 id="sync-history" className={HEADING}>
        {t('sync.history')}
      </h2>
      <ul className="flex flex-col divide-y divide-board">
        {rows.map(({ key, row }) => (
          <li key={key}>{row}</li>
        ))}
      </ul>
      {batches.length > 0 && (
        <button
          type="button"
          disabled={erase.isPending}
          onClick={() => setAsking(true)}
          className={`${SECONDARY} mt-2 self-start`}
        >
          {t('sync.erase')}
        </button>
      )}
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
