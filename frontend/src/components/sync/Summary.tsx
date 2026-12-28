// O que uma importação é agora, em números, e o que dá para fazer com ela.
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useConfirm, useRestore, useUndo, working, type Batch } from '../../app/sync'
import { ConfirmDialog } from '../ui/confirm'
import { CARD, PRIMARY, SECONDARY } from './shared'

// 'rewatch' e 'dated' são parte do que vai ser gravado, por isso vêm logo depois.
const GROUPS = [
  'rewatch',
  'dated',
  'wanted',
  'present',
  'series',
  'review',
  'unfinished',
  'ignored',
  'disabled',
] as const

/** "3 filmes · 10 episódios". */
function useAmount() {
  const { t } = useTranslation()
  return (all: number, movies: number) =>
    [movies && t('sync.movies', { count: movies }), all - movies && t('sync.episodes', { count: all - movies })]
      .filter(Boolean)
      .join(' · ') || t('sync.counts.nothing')
}

export function Progress({ batch }: { batch: Batch }) {
  const { t } = useTranslation()
  const { done, total } = batch.progress
  // Enquanto chega em partes, não se sabe quanto falta.
  if (batch.stage === 'receiving') {
    return (
      <div className="flex flex-col gap-2">
        <p role="status" className="font-bold">
          {t('sync.stage.receiving')}
        </p>
        <p className="text-sm text-quiet">{t('sync.received', { total })}</p>
        <p className="text-sm text-soft">{t('sync.canClose')}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="font-bold">
        {t(`sync.stage.${batch.stage}`)}
      </p>
      <progress
        aria-label={t(`sync.stage.${batch.stage}`)}
        value={done}
        max={total || 1}
        className="h-2 w-full accent-ink"
      />
      <p className="text-sm text-quiet">{t('sync.progress', { done, total })}</p>
      <p className="text-sm text-soft">{t(batch.error ? 'sync.providerDown' : 'sync.canClose')}</p>
    </div>
  )
}

export function Counts({ batch }: { batch: Batch }) {
  const { t } = useTranslation()
  const amount = useAmount()
  const { counts } = batch
  const done = batch.stage === 'done'
  const rows: [string, string | number][] = [
    done
      ? [t('sync.counts.recorded'), amount(counts.recorded, counts.recorded_movies)]
      : [t('sync.counts.ready'), amount(counts.ready, counts.movies)],
    ...GROUPS.filter((group) => counts[group]).map((group): [string, number] => [
      t(`sync.counts.${group}`),
      counts[group],
    ]),
  ]
  if (batch.repeated) rows.push([t('sync.counts.repeated'), batch.repeated])
  if (batch.invalid) rows.push([t('sync.counts.invalid'), batch.invalid])

  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-soft">{label}</dt>
          <dd className="text-right font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Desfaz uma importação, ou descarta a que ainda não foi gravada. */
export function Undo({ batch, disabled }: { batch: Batch; disabled?: boolean }) {
  const { t } = useTranslation()
  const undo = useUndo()
  const [asking, setAsking] = useState(false)
  // O que veio da extensão não volta sozinho; um arquivo pode ser enviado de novo.
  const from = batch.origin === 'extension' ? 'Extension' : ''

  return (
    <>
      <button type="button" disabled={disabled || undo.isPending} onClick={() => setAsking(true)} className={SECONDARY}>
        {t(batch.confirmed ? 'sync.undo' : 'sync.discard')}
      </button>
      <ConfirmDialog
        open={asking}
        title={t(batch.confirmed ? 'sync.undoAsk' : 'sync.discardAsk')}
        description={t(batch.confirmed ? `sync.undoHint${from}` : `sync.discardHint${from}`)}
        confirm={t(batch.confirmed ? 'sync.undo' : 'sync.discard')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => undo.mutate(batch.id)}
        onClose={() => setAsking(false)}
      />
    </>
  )
}

/** Traz de volta o que a extensão enviou e foi desfeito. */
export function Restore({ batch }: { batch: Batch }) {
  const { t } = useTranslation()
  const restore = useRestore()
  if (!batch.restorable) return null

  return (
    <div className="flex flex-wrap gap-2 self-start">
      <button type="button" disabled={restore.isPending} onClick={() => restore.mutate({ id: batch.id })} className={SECONDARY}>
        {t('sync.restoreImport')}
      </button>
      {batch.trusted && (
        <button
          type="button"
          disabled={restore.isPending}
          onClick={() => restore.mutate({ id: batch.id, auto: true })}
          className={SECONDARY}
        >
          {t('sync.restoreApprove')}
        </button>
      )}
    </div>
  )
}

export function Summary({ batch, changing }: { batch: Batch; changing: number }) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const preview = batch.stage === 'preview'

  if (batch.stage === 'undone') {
    return (
      <div className={`${CARD} flex flex-col gap-3`}>
        <p className="text-soft">{t('sync.undone')}</p>
        <Restore batch={batch} />
      </div>
    )
  }

  return (
    <div className={`${CARD} flex flex-col gap-4`}>
      {working(batch) ? (
        <Progress batch={batch} />
      ) : (
        <>
          <p className="font-bold">{t(`sync.stage.${batch.stage}`)}</p>
          <Counts batch={batch} />
        </>
      )}
      {preview && (
        <>
          {(batch.approval === 'dates' || batch.approval === 'series') && (
            <p className="text-sm font-semibold">{t(`sync.held.${batch.approval}`)}</p>
          )}
          {changing > 0 && <p className="text-sm">{t('sync.statusChanges', { count: changing })}</p>}
          {batch.origin === 'file' && batch.service === 'netflix' && <p className="text-sm text-soft">{t('sync.quickWarning')}</p>}
          {batch.counts.review > 0 && (
            <p className="text-sm text-soft">
              {t('sync.doubtsWait')}{' '}
              <Link to="/sincronizacao" search={{ batch: batch.id, review: batch.id }} className="font-semibold text-ink underline">
                {t('sync.reviewNow')}
              </Link>
            </p>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {preview && (
          <button type="button" disabled={confirm.isPending} onClick={() => confirm.mutate(batch.id)} className={PRIMARY}>
            {t(batch.counts.ready || batch.counts.wanted ? 'sync.confirm' : 'sync.finish')}
          </button>
        )}
        <Undo batch={batch} disabled={confirm.isPending} />
      </div>
    </div>
  )
}
