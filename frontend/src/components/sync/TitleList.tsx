// Os títulos de uma importação: o que cada nome virou e o que vai acontecer.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTitleAnswer, working, type BatchDetail, type BatchTitle } from '../../app/sync'
import type { Status } from '../../routes/library-search'
import { FIELD } from '../title/fields'
import { ChooseTitle } from './ChooseTitle'
import { Thumb } from './parts'
import { CARD, HEADING, matchOf, SECONDARY } from './shared'
import { useSlice } from './useSlice'
import { StatusIcon } from '../title/StatusIcon'

const GROUPS = ['ready', 'rewatch', 'dated', 'recorded', 'present', 'review', 'unfinished', 'ignored', 'disabled'] as const

/** A partir de quantos títulos vale um campo para achar um deles. */
const FILTERED_FROM = 20

function Row({ title, editable, onCorrect }: { title: BatchTitle; editable: boolean; onCorrect: () => void }) {
  const { t } = useTranslation()
  const answer = useTitleAnswer()
  const match = matchOf(title)
  // Sem título reconhecido não há o que corrigir: é escolher.
  const action = title.match === 'matched' ? 'correct' : 'pick'
  const counts = GROUPS.filter((group) => title[group])
    .map((group) => `${t(`sync.short.${group}`)}: ${title[group]}`)
    .join(' · ')
  // O que já foi gravado continua lá: ignorar só faz sentido antes.
  const ignorable = title.match !== 'ignored' && !title.recorded

  return (
    <li className="flex gap-3 py-3">
      <Thumb image={title.image} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-semibold break-words">{title.name}</p>
        <p className="text-sm break-words text-soft">
          {match ? `→ ${match}` : t(title.match === 'ignored' ? 'sync.ignoredTitle' : 'sync.doubt')}
        </p>
        {counts && <p className="text-sm text-quiet">{counts}</p>}
        {title.status_change && (
          <p className="flex items-center gap-1.5 text-sm">
            <StatusIcon status={title.status_change as Status} size={14} />
            {t('sync.statusChange', { status: t(`status.${title.status_change as Status}`) })}
          </p>
        )}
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
            onCorrect={() => setCorrecting(title)}
          />
        ))}
      </ul>
      {more}
      {correcting && <ChooseTitle title={correcting} onClose={() => setCorrecting(null)} />}
    </section>
  )
}
