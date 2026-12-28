// O painel da Steam: conectar com a própria chave, ver como está, atualizar e
// desconectar.
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Refused,
  useConnectSteam,
  useDisconnectSteam,
  useRemoveWished,
  useSteam,
  useUpdateSteam,
  type SteamAccount,
} from '../../app/steam'
import { ConfirmDialog } from '../ui/confirm'
import { PanelTabs } from './PanelTabs'
import { PRIMARY, SECONDARY } from './shared'

const KEY_PAGE = 'https://steamcommunity.com/dev/apikey'
const STORE_PAGE = 'https://store.steampowered.com/app/'
const ACCOUNT_PAGE = 'https://store.steampowered.com/account/'
const INPUT = 'h-11 w-full rounded-lg bg-control px-3 font-mono text-sm'
const LINK = 'font-semibold underline'

function Form({ steamId, onDone }: { steamId: boolean; onDone?: () => void }) {
  const { t } = useTranslation()
  const connect = useConnectSteam()
  const [key, setKey] = useState('')
  const [id, setId] = useState('')
  const help = useId()

  function send(event: FormEvent) {
    event.preventDefault()
    connect.mutate(
      { key: key.trim(), steam_id: id.trim() },
      {
        onSuccess: () => {
          setKey('')
          onDone?.()
        },
      },
    )
  }

  const refusal = connect.error instanceof Refused ? connect.error.reason : connect.error ? 'other' : null

  return (
    <form onSubmit={send} aria-describedby={help} className="flex flex-col gap-3">
      <div id={help} className="flex flex-col gap-1 text-sm text-soft">
        <p>
          <a href={KEY_PAGE} target="_blank" rel="noreferrer" className={LINK}>
            {t('sync.steam.getKey')}
          </a>{' '}
          {t('sync.steam.getKeyHint')}
        </p>
        {steamId && (
          <p>
            {t('sync.steam.idHint')}{' '}
            <a href={ACCOUNT_PAGE} target="_blank" rel="noreferrer" className={LINK}>
              {t('sync.steam.accountPage')}
            </a>
            .
          </p>
        )}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t('sync.steam.key')}
        <input
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t('sync.steam.id')}
        <input
          required
          inputMode="numeric"
          autoComplete="off"
          value={id}
          onChange={(event) => setId(event.target.value)}
          className={INPUT}
        />
      </label>
      {refusal && (
        <p role="alert" className="text-sm font-semibold">
          {t(`sync.steam.refused.${refusal}`)}
        </p>
      )}
      <button type="submit" aria-disabled={connect.isPending} disabled={connect.isPending} className={`${PRIMARY} self-start`}>
        {t(connect.isPending ? 'sync.steam.trying' : 'sync.steam.connect')}
      </button>
    </form>
  )
}

function Wishlist({ wishlist }: { wishlist: NonNullable<SteamAccount['wishlist']> }) {
  const { t, i18n } = useTranslation()
  const remove = useRemoveWished()
  const [asking, setAsking] = useState(false)
  const { state, count, removable, left, left_at, unrecognised } = wishlist
  const more = wishlist.left_total - left.length
  const day = left_at && new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(new Date(left_at))

  return (
    <section aria-label={t('sync.steam.wishlist.title')} className="flex flex-col gap-2 text-sm">
      {state === '' && <p>{t('sync.steam.wishlist.count', { count })}</p>}
      {state === 'missing' && <p role="alert">{t('sync.steam.wishlist.missing')}</p>}
      {state === 'empty' && <p role="alert">{t('sync.steam.wishlist.empty')}</p>}
      {removable > 0 && (
        <button type="button" disabled={remove.isPending} onClick={() => setAsking(true)} className={`${SECONDARY} self-start`}>
          {t('sync.steam.wishlist.remove', { count: removable })}
        </button>
      )}
      {day && (
        <p className="text-soft">
          {t('sync.steam.wishlist.left', { day, names: left.join(', ') })}
          {more > 0 && ` ${t('sync.steam.andMore', { count: more })}`}
        </p>
      )}
      {wishlist.unrecognised_total > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
            {t('sync.steam.unrecognised', { count: wishlist.unrecognised_total })}
          </summary>
          <ul className="flex flex-col gap-1 pb-1">
            {unrecognised.map((number) => (
              <li key={number}>
                <a href={`${STORE_PAGE}${number}/`} target="_blank" rel="noreferrer" className={LINK}>
                  {t('sync.steam.wishlist.inStore', { number })}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
      <ConfirmDialog
        open={asking}
        title={t('sync.steam.wishlist.removeAsk')}
        description={t('sync.steam.wishlist.removeHint')}
        confirm={t('sync.steam.wishlist.remove', { count: removable })}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => remove.mutate()}
        onClose={() => setAsking(false)}
      />
    </section>
  )
}

function Connected({ account }: { account: SteamAccount }) {
  const { t, i18n } = useTranslation()
  const update = useUpdateSteam()
  const disconnect = useDisconnectSteam()
  const [changing, setChanging] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const when = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
      new Date(value),
    )
  // Sem a chave, só com outra: o formulário já vem aberto.
  const formOpen = changing || account.problem === 'key'
  const more = account.unrecognised_total - account.unrecognised.length

  return (
    <>
      <p className="font-semibold">{t('sync.steam.as', { name: account.profile_name })}</p>
      {account.problem && (
        <p role="alert" className="text-sm font-semibold">
          {t(`sync.steam.problem.${account.problem}`)}
        </p>
      )}
      <p role="status" className="text-sm text-quiet">
        {account.working
          ? t('sync.steam.updating')
          : account.updated_at
            ? t('sync.steam.updated', { when: when(account.updated_at) })
            : t('sync.steam.never')}
      </p>
      {account.updated_at && (
        <p className="text-sm">
          {t('sync.steam.games', { count: account.games })} {t('sync.steam.inLibrary', { count: account.in_library })}
        </p>
      )}
      <p className="text-sm text-soft">{t('sync.steam.what')}</p>
      {account.unrecognised_total > 0 && (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
            {t('sync.steam.unrecognised', { count: account.unrecognised_total })}
          </summary>
          <ul className="flex flex-col gap-1 pb-1 text-soft">
            {account.unrecognised.map((name, index) => (
              <li key={`${index} ${name}`}>{name}</li>
            ))}
          </ul>
          {more > 0 && <p className="text-quiet">{t('sync.steam.andMore', { count: more })}</p>}
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={account.working || update.isPending}
          onClick={() => update.mutate()}
          className={PRIMARY}
        >
          {t('sync.steam.updateNow')}
        </button>
        {account.problem !== 'key' && (
          <button type="button" aria-expanded={changing} onClick={() => setChanging(!changing)} className={SECONDARY}>
            {t('sync.steam.changeKey')}
          </button>
        )}
        <button type="button" onClick={() => setLeaving(true)} className={SECONDARY}>
          {t('sync.steam.disconnect')}
        </button>
      </div>
      {formOpen && <Form steamId onDone={() => setChanging(false)} />}
      <ConfirmDialog
        open={leaving}
        title={t('sync.steam.disconnectAsk')}
        description={t('sync.steam.disconnectHint')}
        confirm={t('sync.steam.disconnect')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => disconnect.mutate()}
        onClose={() => setLeaving(false)}
      />
    </>
  )
}

/** A conta conectada; com lista de desejos, ela fica numa aba. */
function Tabbed({ account }: { account: SteamAccount }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'account' | 'wishlist'>('account')
  if (!account.wishlist) return <Connected account={account} />

  return (
    <PanelTabs
      label={t('sync.tabs.steam')}
      tabs={[
        { id: 'account', label: t('sync.tabs.account') },
        { id: 'wishlist', label: t('sync.steam.wishlist.title') },
      ]}
      value={tab}
      onChange={setTab}
    >
      {tab === 'account' ? (
        <div className="flex flex-col gap-3">
          <Connected account={account} />
        </div>
      ) : (
        <Wishlist wishlist={account.wishlist} />
      )}
    </PanelTabs>
  )
}

export function SteamPanel() {
  const { t } = useTranslation()
  const steam = useSteam()
  if (!steam.data) return null
  const { account, scheduled_import } = steam.data

  return (
    <div className="flex flex-col gap-3">
      {account && scheduled_import && (
        <p role="alert" className="text-sm font-semibold">
          {t('sync.steam.scheduled')}
        </p>
      )}
      {account ? (
        <Tabbed account={account} />
      ) : (
        <>
          <p className="text-sm">{t('sync.steam.intro')}</p>
          <Form steamId />
          <p className="text-sm text-quiet">{t('sync.steam.limited')}</p>
        </>
      )}
    </div>
  )
}
