// "Importações": o histórico, o que está agendado e o que foi ignorado. No
// histórico, as dos serviços de streaming e as do Yamtrack, juntas, cada uma com
// o selo de como está.
import { Fragment, useState, type ReactNode } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { pending, useImportHistory, type ImportResult, type ImportSchedule } from '../../app/imports'
import {
  HISTORY_PAGE,
  serviceName,
  useBatches,
  useErase,
  useReview,
  useTitleAnswer,
  working,
  type Batch,
  type SyncTitle,
} from '../../app/sync'
import { ConfirmDialog } from '../ui/confirm'
import { Badge, type Tone } from './Badge'
import { PanelTabs } from './PanelTabs'
import { Scheduled } from './Scheduled'
import { sourceName } from './services'
import { CARD, HEADING, PRIMARY, SECONDARY } from './shared'
import { HISTORY_ID } from './Strip'
import { Counts, Progress, Restore, Undo } from './Summary'

type Row = { tone: Tone; state: 'running' | 'check' | 'done' | 'warnings' | 'failed' | 'undone' }

const BADGES = {
  running: { tone: 'run', state: 'running' },
  check: { tone: 'warn', state: 'check' },
  done: { tone: 'ok', state: 'done' },
  warnings: { tone: 'warn', state: 'warnings' },
  failed: { tone: 'bad', state: 'failed' },
  undone: { tone: 'off', state: 'undone' },
} satisfies Record<string, Row>

function batchBadge(batch: Batch): Row {
  if (working(batch)) return BADGES.running
  if (batch.stage === 'preview') return BADGES.check
  if (batch.stage === 'undone') return BADGES.undone
  return batch.invalid ? BADGES.warnings : BADGES.done
}

function resultBadge(result: ImportResult): Row {
  if (pending(result)) return BADGES.running
  if (result.state === 'failed') return BADGES.failed
  return result.warnings ? BADGES.warnings : BADGES.done
}

type ItemProps = {
  name: string
  day: string
  text: ReactNode
  badge: Row
  /** O que se pode fazer sem abrir a linha. */
  actions?: ReactNode
  /** O que aparece ao abrir. */
  details?: ReactNode
}

function Item({ name, day, text, badge, actions, details }: ItemProps) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const when = formatDay(day, i18n.language)

  return (
    <li className="flex flex-col gap-2 py-3">
      {/* Largo, uma linha em colunas, a data e a seta sempre no mesmo lugar;
          estreito, o nome, a data e a seta em cima, e o resto embaixo. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-3 gap-y-2 @2xl:grid-cols-[7rem_minmax(0,1fr)_auto_5rem_2.75rem]">
        <p className="col-start-1 row-start-1 font-semibold break-words">{name}</p>
        <p className="col-span-3 row-start-3 text-sm break-words text-soft empty:hidden @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1">
          {text}
        </p>
        <div className="col-span-3 row-start-2 flex flex-wrap items-center gap-2 @2xl:col-span-1 @2xl:col-start-3 @2xl:row-start-1 @2xl:justify-end">
          <Badge tone={badge.tone}>{t(`sync.history_.${badge.state}`)}</Badge>
          {actions}
        </div>
        <p className="col-start-2 row-start-1 text-right text-sm text-quiet @2xl:col-start-4">{when}</p>
        {details && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t('sync.history_.details', { name, day: when })}
            onClick={() => setOpen(!open)}
            className="col-start-3 row-start-1 grid size-11 place-items-center rounded-full hover:bg-control @2xl:col-start-5"
          >
            {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
      {open && <div className="flex flex-col gap-3 rounded-lg bg-bg p-3">{details}</div>}
    </li>
  )
}

function BatchItem({ batch }: { batch: Batch }) {
  const { t } = useTranslation()
  const { counts, stage } = batch
  const running = working(batch)
  const text = running
    ? null
    : stage === 'preview'
      ? t('sync.history_.ready', { count: counts.ready + counts.wanted })
      : stage === 'undone'
        ? t('sync.undone')
        : [
            batch.approval === 'auto' && t('sync.history_.automatic'),
            t('sync.history_.recorded', { count: counts.recorded }),
            counts.wanted > 0 && `${t('sync.short.wanted')}: ${counts.wanted}`,
          ]
            .filter(Boolean)
            .join(' · ')

  return (
    <>
      <Item
        name={serviceName(t, batch.service)}
        day={batch.created_at}
        text={text}
        badge={batchBadge(batch)}
        actions={
          <>
            {batch.doubts > 0 && (
              <Link
                to="/sincronizacao"
                search={{ review: batch.id }}
                className="inline-flex min-h-11 items-center"
              >
                <Badge tone="warn">{t('sync.history_.doubts', { count: batch.doubts })}</Badge>
              </Link>
            )}
            {stage === 'preview' && (
              <Link to="/sincronizacao" search={{ batch: batch.id }} className={`${PRIMARY} flex items-center`}>
                {t('sync.check')}
              </Link>
            )}
          </>
        }
        details={
          <>
            {!running && stage !== 'undone' && <Counts batch={batch} />}
            <div className="flex flex-wrap gap-2">
              <Link to="/sincronizacao" search={{ batch: batch.id }} className={`${SECONDARY} flex items-center`}>
                {t(running ? 'sync.follow' : 'sync.history_.titles')}
              </Link>
              {stage === 'done' && <Undo batch={batch} />}
              {stage === 'undone' && <Restore batch={batch} />}
            </div>
          </>
        }
      />
      {running && (
        <li className="pb-3">
          <Progress batch={batch} />
        </li>
      )}
    </>
  )
}

/** Os textos são do Yamtrack, em inglês. */
function ResultItem({ result }: { result: ImportResult }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const name = sourceName(t, result.source)

  return (
    <Item
      name={name}
      day={result.date}
      text={result.summary && <span lang="en">{result.summary.split('\n')[0]}</span>}
      badge={resultBadge(result)}
      actions={
        result.state === 'failed' && (
          <button
            type="button"
            aria-label={t('sync.history_.retryOf', { name })}
            // As fontes do histórico são as da grade.
            onClick={() => void navigate({ to: '/sincronizacao', search: { service: result.source as 'trakt' } })}
            className={SECONDARY}
          >
            {t('sync.history_.retry')}
          </button>
        )
      }
      details={
        (result.summary || result.warnings) && (
          <div lang="en" className="flex max-h-60 flex-col gap-2 overflow-y-auto text-sm break-words whitespace-pre-line text-soft">
            {result.summary && <p>{result.summary}</p>}
            {result.warnings && <p>{result.warnings}</p>}
          </div>
        )
      }
    />
  )
}

function Ignored({ titles }: { titles: SyncTitle[] }) {
  const { t } = useTranslation()
  const answer = useTitleAnswer()
  if (!titles.length) return <p className="text-sm text-quiet">{t('sync.history_.noneIgnored')}</p>

  return (
    <ul className="flex flex-col divide-y divide-board">
      {titles.map((title) => (
        <li key={title.id} className="flex items-center gap-3 py-2 text-sm">
          <span className="min-w-0 flex-1 break-words">{title.name}</span>
          <button
            type="button"
            aria-label={t('sync.restoreOf', { title: title.name })}
            onClick={() => answer.mutate({ id: title.id, action: 'restore' })}
            className={SECONDARY}
          >
            {t('sync.restore')}
          </button>
        </li>
      ))}
    </ul>
  )
}

type Tab = 'history' | 'scheduled' | 'ignored'

export function History({ schedules }: { schedules: ImportSchedule[] }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('history')
  const [shown, setShown] = useState(HISTORY_PAGE)
  const batches = useBatches(shown)
  const imports = useImportHistory(shown)
  const ignored = useReview().data?.ignored ?? []
  const erase = useErase()
  const [asking, setAsking] = useState(false)

  const received = batches.data?.results ?? []
  const rows = [
    ...received.map((batch) => ({
      key: `batch-${batch.id}`,
      at: Date.parse(batch.created_at),
      // O que ainda espera alguma coisa não sai da lista por ser velho.
      waits: working(batch) || batch.stage === 'preview' || batch.doubts > 0,
      row: <BatchItem batch={batch} />,
    })),
    ...(imports.data?.results ?? []).map((result) => ({
      key: `result-${result.id}`,
      at: Date.parse(result.date),
      waits: pending(result),
      row: <ResultItem result={result} />,
    })),
  ].sort((one, other) => other.at - one.at)
  const visible = rows.filter((one, index) => index < shown || one.waits)
  const more = rows.length > visible.length || !!batches.data?.more || !!imports.data?.more

  if (!rows.length && !schedules.length && !ignored.length) return null

  const counted = (label: string, total: number) => (total ? `${label} (${total})` : label)

  return (
    <section id={HISTORY_ID} aria-labelledby="sync-history-title" className={`${CARD} flex flex-col gap-3`}>
      <h2 id="sync-history-title" className={HEADING}>
        {t('sync.history')}
      </h2>
      <PanelTabs<Tab>
        label={t('sync.history_.tabs')}
        tabs={[
          { id: 'history', label: t('sync.history_.tab') },
          { id: 'scheduled', label: counted(t('sync.scheduled.title'), schedules.length) },
          { id: 'ignored', label: counted(t('sync.history_.ignored'), ignored.length) },
        ]}
        value={tab}
        onChange={setTab}
      >
        {tab === 'scheduled' ? (
          <Scheduled schedules={schedules} />
        ) : tab === 'ignored' ? (
          <Ignored titles={ignored} />
        ) : (
          <div className="flex flex-col gap-2">
            {!rows.length && <p className="text-sm text-quiet">{t('sync.history_.none')}</p>}
            <ul className="@container flex flex-col divide-y divide-board">
              {visible.map(({ key, row }) => (
                <Fragment key={key}>{row}</Fragment>
              ))}
            </ul>
            {more && (
              <button type="button" onClick={() => setShown(shown + HISTORY_PAGE)} className={`${SECONDARY} self-center`}>
                {t('sync.more')}
              </button>
            )}
          </div>
        )}
      </PanelTabs>
      {(received.length > 0 || ignored.length > 0) && (
        <button
          type="button"
          disabled={erase.isPending}
          onClick={() => setAsking(true)}
          className={`${SECONDARY} self-start`}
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
