// O que o cartão de um serviço da extensão diz e faz: sincronizar daqui, o que a
// última sincronização achou e o serviço que ficou desligado (spec 0028).
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { useExtension } from '../../app/extension'
import type { Batch, Connection } from '../../app/sync'
import { PRIMARY, SECONDARY } from './shared'

type Said = Connection['services'][number]

type Props = {
  id: string
  name: string
  extension: ReturnType<typeof useExtension>
  batches: Batch[]
  /** O que cada navegador ligado contou deste serviço. */
  said: Said[]
}

export function CardSync({ id, name, extension, batches, said }: Props) {
  const { t } = useTranslation()
  const { state, progress } = extension
  const mine = state?.connected ? state.services.find((one) => one.id === id) : undefined
  // A falha é da extensão inteira: aparece no cartão em que se pediu.
  const [asked, setAsked] = useState(false)
  const several = (state?.services.filter((one) => one.on).length ?? 0) > 1

  return (
    <>
      <Last id={id} batches={batches} said={said} />
      {mine && !mine.on && <p className="text-sm text-quiet">{t('sync.card.off', { service: name })}</p>}
      {mine?.on && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label={t('sync.card.syncOf', { name })}
              disabled={state!.running}
              onClick={() => {
                setAsked(true)
                extension.sync()
              }}
              className={PRIMARY}
            >
              {t(state!.running ? 'sync.links.syncing' : 'sync.links.syncNow')}
            </button>
            {state!.running && progress?.service === id && (
              <button type="button" onClick={extension.cancel} className={SECONDARY}>
                {t('sync.card.cancel')}
              </button>
            )}
          </div>
          {state!.running && progress?.service === id && (
            <p role="status" className="text-sm text-quiet">
              {t('sync.card.reading', { read: progress.read })}
            </p>
          )}
          {several && <p className="text-[13px] text-quiet">{t('sync.card.all')}</p>}
          {asked && (extension.failed || extension.silent) && (
            <p role="alert" className="text-sm">
              {t(extension.silent ? 'sync.links.noAnswer' : 'sync.links.failed')}
            </p>
          )}
        </div>
      )}
    </>
  )
}

/** O que a última sincronização que terminou achou. */
function Last({ id, batches, said }: { id: string; batches: Batch[]; said: Said[] }) {
  const { t, i18n } = useTranslation()
  const last = said
    .filter((one) => one.synced_at)
    .sort((a, b) => Date.parse(b.synced_at!) - Date.parse(a.synced_at!))[0]
  if (!last) return null
  const when = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
    new Date(last.synced_at!),
  )
  const batch = batches.find((one) => one.id === last.batch_id)
  const how = batch?.stage === 'preview' ? 'check' : batch?.stage === 'done' && batch.approval === 'auto' ? 'auto' : null
  const back = batches.find((one) => one.service === id && one.restorable)

  return (
    <div role="status" className="flex flex-col gap-0.5 text-sm">
      <p className="text-quiet">{t('sync.card.last', { when })}</p>
      <p>
        {last.new ? t('sync.card.new', { count: last.new }) : t('sync.card.nothing')}
        {how && `, ${t(`sync.card.${how}`)}`}
      </p>
      {last.undone > 0 && (
        <p>
          {t('sync.card.undone', { count: last.undone })}{' '}
          {back && (
            <Link to="/sincronizacao" search={{ batch: back.id }} className="font-semibold underline">
              {t('sync.card.bringBack')}
            </Link>
          )}
        </p>
      )}
    </div>
  )
}
