import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STATUSES, type Status } from '../../routes/library-search'
import type { Title } from '../title'
import { useAskWhen } from '../title/useAskWhen'
import { Chip } from '../ui/chip'
import { StatusIcon } from '../title/StatusIcon'

type Props = { title: Title; saving: boolean; onChange: (status: Status, date?: string | null) => void }

export function StatusPicker({ title, saving, onChange }: Props) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)
  const { ask, dialog } = useAskWhen()

  const choose = (status: Status) => {
    if (saving || status === title.status) return setConfirming(false)
    // Concluir uma série marca todos os episódios lançados: pede confirmação.
    if (status === 'Completed' && title.media_type === 'tv') return setConfirming(true)
    setConfirming(false)
    if (status === 'Completed') {
      return ask({ heading: title.title, question: t('when.question'), run: (date) => onChange(status, date) })
    }
    onChange(status)
  }

  return (
    <section aria-label={t('card.status')} className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{t('card.status')}</h3>
      <div role="group" aria-label={t('card.status')} aria-busy={saving} className="flex flex-wrap gap-2">
        {STATUSES.map((status) => (
          <Chip key={status} on={title.status === status} aria-disabled={saving} onClick={() => choose(status)}>
            <StatusIcon status={status} size={15} />
            {t(`status.${status}`, { context: title.media_type })}
          </Chip>
        ))}
      </div>
      {saving && <p className="text-sm text-quiet">{t('card.saving')}</p>}
      {dialog}
      {confirming && (
        <div role="group" aria-labelledby="confirm-series" className="flex flex-col gap-3 rounded-lg bg-bg p-3">
          <p id="confirm-series" className="text-sm">
            {t('card.completeSeries')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => {
                setConfirming(false)
                onChange('Completed')
              }}
              className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
            >
              {t('card.completeConfirm')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="h-11 rounded-lg bg-control px-4 text-sm font-semibold"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
