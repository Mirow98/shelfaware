// Os títulos de uma importação: o que cada nome virou e o que vai acontecer.
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useDayAnswer, useTitleAnswer, working, type BatchDetail, type BatchTitle } from '../../app/sync'
import type { Status } from '../../routes/library-search'
import { FIELD } from '../title/fields'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { ChooseTitle } from './ChooseTitle'
import { EpisodePicker } from './EpisodePicker'
import { Thumb } from './parts'
import { CARD, HEADING, matchOf, SECONDARY } from './shared'
import { useSlice } from './useSlice'
import { StatusIcon } from '../title/StatusIcon'

const GROUPS = [
  'ready',
  'rewatch',
  'dated',
  'recorded',
  'wanted',
  'present',
  'series',
  'review',
  'unfinished',
  'ignored',
  'disabled',
] as const

/** A partir de quantos títulos vale um campo para achar um deles. */
const FILTERED_FROM = 20
/** Tantos de um título no mesmo dia pedem um olhar: o serviço pode errar a data. */
const BULK_FROM = 10
/** Até quantas datas aparecem sem abrir. */
const OPEN_DATES = 3

/** As datas que serão gravadas, cada uma podendo ficar de fora. */
function Days({ batch, title }: { batch: number; title: BatchTitle }) {
  const { t, i18n } = useTranslation()
  const answer = useDayAnswer()
  if (!title.days.length) return null
  const day = (value: string) => formatDay(value, i18n.language)

  const list = (
    <ul className="flex flex-col gap-1">
      {title.days.map((one) => (
        <li key={one.day} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="min-w-0 flex-1">
            {day(one.day)}
            {one.count > 0 && ` · ${t('sync.days.records', { count: one.count })}`}
            {one.left_out > 0 && ` · ${t('sync.days.leftOut', { count: one.left_out })}`}
          </span>
          {[false, true]
            .filter((record) => (record ? one.left_out : one.count) > 0)
            .map((record) => (
              <button
                key={String(record)}
                type="button"
                disabled={answer.isPending}
                aria-label={t(record ? 'sync.days.recordOf' : 'sync.days.leaveOf', { day: day(one.day), title: title.name })}
                onClick={() => answer.mutate({ batch, title: title.id, day: one.day, record })}
                className={SECONDARY}
              >
                {t(record ? 'sync.days.record' : 'sync.days.leave')}
              </button>
            ))}
        </li>
      ))}
    </ul>
  )

  return (
    <>
      {title.days
        .filter((one) => one.count >= BULK_FROM)
        .map((one) => (
          <p key={one.day} className="text-sm font-semibold">
            {t('sync.days.bulk', { count: one.count, day: day(one.day) })}
          </p>
        ))}
      {title.days.length > OPEN_DATES ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
            {t('sync.days.all', { total: title.days.length })}
          </summary>
          {list}
        </details>
      ) : (
        list
      )}
    </>
  )
}

type RowProps = {
  title: BatchTitle
  editable: boolean
  onCorrect: () => void
  onEpisodes: () => void
  preview: number | null
}

function Row({ title, editable, onCorrect, onEpisodes, preview }: RowProps) {
  const { t } = useTranslation()
  const answer = useTitleAnswer()
  const match = matchOf(title)
  // Sem título reconhecido não há o que corrigir: é escolher.
  const action = title.match === 'matched' ? 'correct' : 'pick'
  const counts = GROUPS.filter((group) => title[group])
    .map((group) => `${t(`sync.short.${group}`)}: ${title[group]}`)
    .join(' · ')
  // O que já foi gravado continua lá: ignorar só faz sentido antes. Fora da
  // prévia, o que está em 'wanted' já entrou em Quero assistir.
  const written = title.recorded || (preview === null && title.wanted)
  const ignorable = title.match !== 'ignored' && !written

  return (
    <li className="flex gap-3 py-3">
      <Thumb image={title.image} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-semibold break-words">{title.name}</p>
        <p className="text-sm break-words text-soft">
          {match ? `→ ${match}` : t(title.match === 'ignored' ? 'sync.ignoredTitle' : 'sync.doubt')}
        </p>
        {counts && <p className="text-sm text-quiet">{counts}</p>}
        {title.series > 0 && title.media_type && title.media_id && (
          <Link
            to="/titulo/$media/$source/$id"
            params={{ media: title.media_type, source: 'tmdb', id: title.media_id }}
            aria-label={t('sync.openSeriesOf', { title: title.name })}
            className="flex min-h-11 items-center self-start text-sm font-semibold underline"
          >
            {t('sync.openSeries')}
          </Link>
        )}
        {title.status_change && (
          <p className="flex items-center gap-1.5 text-sm">
            <StatusIcon status={title.status_change as Status} size={14} />
            {t('sync.statusChange', { status: t(`status.${title.status_change as Status}`) })}
          </p>
        )}
        {preview !== null && <Days batch={preview} title={title} />}
        {editable && (
          <div className="mt-1 flex flex-wrap gap-2">
            {title.match === 'ignored' ? (
              <button
                type="button"
                aria-label={t('sync.restoreOf', { title: title.name })}
                onClick={() => answer.mutate({ id: title.id, action: 'restore' })}
                className={SECONDARY}
              >
                {t('sync.restore')}
              </button>
            ) : (
              <button
                type="button"
                aria-label={t(`sync.${action}Of`, { title: title.name })}
                onClick={onCorrect}
                className={SECONDARY}
              >
                {t(`sync.${action}`)}
              </button>
            )}
            {preview !== null && title.match === 'matched' && title.media_type === 'tv' && title.series === 0 && (
              <button
                type="button"
                aria-label={t('sync.picker.seeOf', { title: title.name })}
                onClick={onEpisodes}
                className={SECONDARY}
              >
                {t('sync.picker.see')}
              </button>
            )}
            {ignorable && (
              <button
                type="button"
                aria-label={t('sync.ignoreOf', { title: title.name })}
                onClick={() => answer.mutate({ id: title.id, action: 'ignore' })}
                className={SECONDARY}
              >
                {t('sync.ignore')}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

export function TitleList({ batch }: { batch: BatchDetail }) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState('')
  const [correcting, setCorrecting] = useState<BatchTitle | null>(null)
  const [listing, setListing] = useState<BatchTitle | null>(null)
  const wanted = filter.trim().toLocaleLowerCase()
  // Os que mudam de status vêm primeiro: são os que pedem um olhar.
  const found = batch.titles
    .filter((title) => `${title.name} ${title.matched_title}`.toLocaleLowerCase().includes(wanted))
    .sort((a, b) => Number(!!b.status_change) - Number(!!a.status_change))
  const { visible, more } = useSlice(found, 100)

  if (!batch.titles.length) return null

  return (
    <section aria-labelledby="sync-titles" className={`${CARD} flex flex-col gap-2`}>
      <h3 id="sync-titles" className={HEADING}>
        {t('sync.titles')} ({batch.titles.length})
      </h3>
      {batch.titles.length > FILTERED_FROM && (
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          aria-label={t('sync.filter')}
          placeholder={t('sync.filter')}
          className={FIELD}
        />
      )}
      <ul className="flex flex-col divide-y divide-board">
        {visible.map((title) => (
          <Row
            key={title.id}
            title={title}
            editable={!working(batch)}
            preview={batch.stage === 'preview' ? batch.id : null}
            onCorrect={() => setCorrecting(title)}
            onEpisodes={() => setListing(title)}
          />
        ))}
      </ul>
      {more}
      {correcting && <ChooseTitle title={correcting} onClose={() => setCorrecting(null)} />}
      {listing && (
        <DialogRoot open onOpenChange={(open) => !open && setListing(null)}>
          <DialogPanel
            title={t('sync.picker.seeTitle', { title: listing.name })}
            description={t('sync.picker.seeHint')}
            closeLabel={t('common.close')}
            wide
          >
            <EpisodePicker batch={batch.id} title={listing.id} onSaid={() => setListing(null)} />
          </DialogPanel>
        </DialogRoot>
      )}
    </section>
  )
}
