// "Agendadas": as importações que rodam sozinhas, com a próxima vez e o que as tira.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useRemoveSchedule, type ImportSchedule } from '../../app/imports'
import { ConfirmDialog } from '../ui/confirm'
import { sourceName } from './services'
import { CARD, HEADING, SECONDARY } from './shared'

export function Scheduled({ schedules }: { schedules: ImportSchedule[] }) {
  const { t, i18n } = useTranslation()
  const remove = useRemoveSchedule()
  const [asking, setAsking] = useState<ImportSchedule>()
  const named = (one: ImportSchedule) => [sourceName(t, one.source), one.user].filter(Boolean).join(' · ')
  // No horário da instância, o mesmo do campo em que ele foi escolhido.
  const when = (value: string) => `${formatDay(value, i18n.language)}, ${value.slice(11, 16)}`

  return (
    <section aria-labelledby="sync-scheduled" className={`${CARD} flex flex-col gap-2`}>
      <h2 id="sync-scheduled" className={HEADING}>
        {t('sync.scheduled.title')}
      </h2>
      <ul className="flex flex-col divide-y divide-board">
        {schedules.map((one) => (
          <li key={one.id} className="flex flex-wrap items-center gap-3 py-2">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold break-words">{named(one)}</p>
              <p className="text-quiet">
                {[
                  t(`sync.scheduled.every.${one.frequency}`),
                  t('sync.scheduled.next', { when: when(one.next_run) }),
                  t(`sync.scheduled.mode.${one.mode}`),
                ].join(' · ')}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('sync.scheduled.removeOf', { name: named(one) })}
              disabled={remove.isPending}
              onClick={() => setAsking(one)}
              className={SECONDARY}
            >
              {t('sync.scheduled.remove')}
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!asking}
        title={t('sync.scheduled.ask')}
        description={t('sync.scheduled.hint')}
        confirm={t('sync.scheduled.remove')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => asking && remove.mutate(asking.id)}
        onClose={() => setAsking(undefined)}
      />
    </section>
  )
}
