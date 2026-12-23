// Os navegadores ligados pela extensão, e o que cada um disse de cada serviço.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { connectedSince, useConnections, useDisconnect, useNewCode, type Connection } from '../../app/sync'
import { ConfirmDialog } from '../ui/confirm'
import { CARD, HEADING, PRIMARY, SECONDARY } from './shared'

// A extensão ainda não existe (spec 0008): até lá, ninguém é convidado a ligá-la.
const EXTENSION_READY = false
// Sem notícias por tanto tempo, vale avisar.
const SILENT_AFTER = 7 * 24 * 60 * 60 * 1000
const SERVICES: Record<string, string> = { netflix: 'Netflix' }

function Browser({ link, now, disconnect }: { link: Connection; now: number; disconnect: () => void }) {
  const { t, i18n } = useTranslation()
  const name = link.name || t('sync.links.unnamed')
  const day = (value: string) => formatDay(value, i18n.language)
  const heard = link.last_used_at
    ? t(now - Date.parse(link.last_used_at) > SILENT_AFTER ? 'sync.links.silent' : 'sync.links.heard', {
        day: day(link.last_used_at),
      })
    : t('sync.links.never')

  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="min-w-0 flex-1 font-semibold">{name}</span>
        <button
          type="button"
          aria-label={t('sync.links.disconnectOf', { name })}
          onClick={disconnect}
          className={SECONDARY}
        >
          {t('sync.links.disconnect')}
        </button>
      </div>
      <p className="text-sm text-quiet">{heard}</p>
      {link.services.map((one) => (
        <p key={`${one.service} ${one.profile}`} className="text-sm">
          {SERVICES[one.service] ?? one.service}: {t(`sync.links.state.${one.state}`)}
          {one.last_viewing_at && ` · ${t('sync.links.upTo', { day: day(one.last_viewing_at) })}`}
        </p>
      ))}
    </li>
  )
}

export function Connections({ canConnect = EXTENSION_READY }: { canConnect?: boolean }) {
  const { t, i18n } = useTranslation()
  const code = useNewCode()
  const disconnect = useDisconnect()
  // Os que já existiam quando o código foi pedido.
  const [known, setKnown] = useState<number[]>([])
  const [leaving, setLeaving] = useState<number | null>(null)
  const links = useConnections(code.data && { known, until: code.data.expires_at })
  const [now] = useState(Date.now)
  const shown = code.data && !connectedSince(links.data, known) ? code.data : null

  if (!canConnect && !links.data?.length) return null

  return (
    <section aria-labelledby="sync-links" className={`${CARD} flex flex-col gap-3`}>
      <h2 id="sync-links" className={HEADING}>
        {t('sync.links.title')}
      </h2>
      {links.data?.length ? (
        <ul className="flex flex-col divide-y divide-board">
          {links.data.map((link) => (
            <Browser key={link.id} link={link} now={now} disconnect={() => setLeaving(link.id)} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-soft">{t('sync.links.none')}</p>
      )}
      {shown && (
        <div role="status" className="flex flex-col gap-1">
          <p className="text-sm">{t('sync.links.code')}</p>
          <p className="font-mono text-2xl font-bold tracking-widest">{shown.code}</p>
          <p className="text-sm text-quiet">
            {t('sync.links.codeUntil', {
              time: new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(
                new Date(shown.expires_at),
              ),
            })}
          </p>
        </div>
      )}
      {/* Pedir outro serve quando o código venceu: o anterior deixa de valer. */}
      {canConnect && (
        <button
          type="button"
          disabled={code.isPending}
          onClick={() => {
            setKnown(links.data?.map((link) => link.id) ?? [])
            code.mutate()
          }}
          className={`${shown ? SECONDARY : PRIMARY} self-start`}
        >
          {t(shown ? 'sync.links.another' : 'sync.links.connect')}
        </button>
      )}
      <ConfirmDialog
        open={leaving !== null}
        title={t('sync.links.disconnectAsk')}
        description={t('sync.links.disconnectHint')}
        confirm={t('sync.links.disconnect')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => leaving !== null && disconnect.mutate(leaving)}
        onClose={() => setLeaving(null)}
      />
    </section>
  )
}
