// A extensão: a deste navegador, para sincronizar daqui, e os navegadores ligados,
// com o que cada um disse de cada serviço.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ExtensionState, useExtension } from '../../app/extension'
import { formatDay } from '../../app/format'
import { connectedSince, serviceName, useConnections, useDisconnect, useNewCode, type Connection } from '../../app/sync'
import { useDelayed } from '../../app/useDelayed'
import { ConfirmDialog } from '../ui/confirm'
import { HEADING, PRIMARY, SECONDARY } from './shared'

// Sem notícias por tanto tempo, vale avisar.
const SILENT_AFTER = 7 * 24 * 60 * 60 * 1000

type BrowserProps = { link: Connection; service: string; now: number; disconnect: () => void }

function Browser({ link, service, now, disconnect }: BrowserProps) {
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
      {link.services.filter((one) => one.service === service).map((one) => (
        <p key={`${one.service} ${one.profile}`} className="text-sm">
          {serviceName(t, one.service)}: {t(`sync.links.state.${one.state}`)}
          {one.last_viewing_at && ` · ${t('sync.links.upTo', { day: day(one.last_viewing_at) })}`}
        </p>
      ))}
    </li>
  )
}

/** O que um serviço ligado precisa que se faça, se precisa de algo. */
function Service({ one, openLogin }: { one: ExtensionState['services'][number]; openLogin: () => void }) {
  const { t } = useTranslation()
  const service = serviceName(t, one.id)
  if (!one.on) return <p className="text-sm text-quiet">{t('sync.links.turnOn', { service })}</p>
  return (
    <>
      {one.state === 'needs_login' && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm font-semibold">{t('sync.links.loginAgain', { service })}</p>
          <button type="button" onClick={openLogin} className={SECONDARY}>
            {t('sync.links.login')}
          </button>
        </div>
      )}
      {/* Só a Netflix tem um arquivo para mandar enquanto isso. */}
      {one.state === 'changed' && one.id === 'netflix' && (
        <p role="alert" className="text-sm font-semibold">
          {t('sync.links.trouble.changedFile', { service })}
        </p>
      )}
      {(one.state === 'other_profile' ||
        (one.state === 'changed' && one.id !== 'netflix') ||
        one.state === 'refused' ||
        one.state === 'offline') && (
        <p role="alert" className="text-sm font-semibold">
          {t(`sync.links.trouble.${one.state}`, { service, profile: one.profile })}
        </p>
      )}
    </>
  )
}

/** A extensão deste navegador, já conectada. */
function Here({ extension, service }: { extension: ReturnType<typeof useExtension>; service: string }) {
  const { t } = useTranslation()
  const { state, progress, failed, silent } = extension
  if (!state) return null
  const mine = state.services.filter((one) => one.id === service)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{t('sync.links.here')}</p>
      {!mine.length && (
        <p className="text-sm font-semibold">{t('sync.links.outdated', { service: serviceName(t, service) })}</p>
      )}
      {mine.map((one) => (
        <Service key={one.id} one={one} openLogin={() => extension.openLogin(one.id)} />
      ))}
      {state.running && progress?.service === service && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="status" className="text-sm text-quiet">
            {t('sync.links.reading', { service: serviceName(t, progress.service), read: progress.read })}
          </p>
          <button type="button" onClick={extension.cancel} className={SECONDARY}>
            {t('sync.links.cancelSync')}
          </button>
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm">
          {t('sync.links.failed')}
        </p>
      )}
      {silent && (
        <p role="alert" className="text-sm">
          {t('sync.links.noAnswer')}
        </p>
      )}
      {mine.some((one) => one.on) && (
        <button type="button" disabled={state.running} onClick={extension.sync} className={`${PRIMARY} self-start`}>
          {t(state.running ? 'sync.links.syncing' : 'sync.links.syncNow')}
        </button>
      )}
    </div>
  )
}

/** A extensão é ouvida pela grade, que está na tela mesmo com os painéis fechados. */
type ConnectionsProps = { extension: ReturnType<typeof useExtension>; service: string }

export function Connections({ extension, service }: ConnectionsProps) {
  const { t, i18n } = useTranslation()
  const here = !!extension.state?.connected
  const unheard = useDelayed(!extension.state, 800)
  const code = useNewCode()
  const disconnect = useDisconnect()
  // Os que já existiam quando o código foi pedido.
  const [known, setKnown] = useState<number[]>([])
  const [leaving, setLeaving] = useState<number | null>(null)
  const links = useConnections(code.data && { known, until: code.data.expires_at })
  const [now] = useState(Date.now)
  const shown = code.data && !connectedSince(links.data, known) ? code.data : null

  function connect() {
    setKnown(links.data?.map((link) => link.id) ?? [])
    code.mutate(undefined, {
      // A extensão daqui, sem chave, recebe o código sem ninguém digitar.
      onSuccess: (made) => {
        if (extension.state && !here) extension.pair(made.code)
      },
    })
  }

  return (
    <section aria-labelledby="sync-links" className="flex flex-col gap-3 border-t border-board pt-4">
      <h2 id="sync-links" className={HEADING}>
        {t('sync.links.title')}
      </h2>
      {here && <Here extension={extension} service={service} />}
      {links.data?.length ? (
        <ul className="flex flex-col divide-y divide-board">
          {links.data.map((link) => (
            <Browser key={link.id} link={link} service={service} now={now} disconnect={() => setLeaving(link.id)} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-soft">{t('sync.links.none')}</p>
      )}
      {unheard && <p className="text-sm text-quiet">{t('sync.links.install')}</p>}
      {shown && (
        <div role="status" className="flex flex-col gap-1">
          <p className="text-sm">{t(here ? 'sync.links.codeThere' : 'sync.links.code')}</p>
          {/* A extensão lê o código daqui quando se clica no ícone dela. */}
          <p data-shelfaware-code className="font-mono text-2xl font-bold tracking-widest">
            {shown.code}
          </p>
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
      <button
        type="button"
        disabled={code.isPending}
        onClick={connect}
        className={`${shown || here ? SECONDARY : PRIMARY} self-start`}
      >
        {t(shown ? 'sync.links.another' : here ? 'sync.links.connectAnother' : 'sync.links.connect')}
      </button>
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
