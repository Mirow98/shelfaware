// O painel de uma importação do Yamtrack: o usuário, o arquivo ou o login, o que
// fazer com o que já existe e quando.
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ImportRefused,
  useImports,
  useStartImport,
  useStartLogin,
  type Frequency,
  type ImportMode,
  type ImportService,
  type Login,
  type LoginService,
  type Source,
} from '../../app/imports'
import { useNotify } from '../../app/notify'
import { SessionExpired } from '../../app/session'
import { SERVICES, sourceName } from './services'
import { PRIMARY } from './shared'

const FIELD = 'h-11 w-full rounded-lg bg-control px-3 text-sm [color-scheme:dark]'
const LABEL = 'flex flex-col gap-1 text-sm font-semibold'
// O mesmo limite do servidor: não vale mandar o que ele vai recusar.
const MAX_BYTES = 19 * 1024 * 1024
const GUIDE = 'https://github.com/FuzzyGrim/Yamtrack/wiki/Media-Import-Configuration'
const LINK = 'font-semibold underline'

type Method = 'user' | 'file' | 'login'
const METHODS = { user: 'byUser', file: 'byFile', login: 'byLogin' } as const

// Onde se registra o aplicativo de cada login, e como a instância o recebe.
const APPS: Record<LoginService, { page: string; settings: [string, string] }> = {
  trakt: { page: 'https://trakt.tv/oauth/applications', settings: ['TRAKT_API', 'TRAKT_API_SECRET'] },
  simkl: { page: 'https://simkl.com/settings/developer/', settings: ['SIMKL_ID', 'SIMKL_SECRET'] },
  anilist: { page: 'https://anilist.co/settings/developer', settings: ['ANILIST_ID', 'ANILIST_SECRET'] },
}

/** O que falta para o login funcionar nesta instância. */
function NotSetUp({ login }: { login: Login }) {
  const { t } = useTranslation()
  const service = SERVICES[login.service].name
  const app = APPS[login.service]

  return (
    <div className="flex flex-col gap-2 text-sm text-soft">
      <p className="font-semibold text-ink">{t('sync.import.notSetUp', { name: service })}</p>
      <p>
        <a href={app.page} target="_blank" rel="noopener noreferrer" className={LINK}>
          {t('sync.import.register', { name: service })}
        </a>{' '}
        {t('sync.import.callback')}
      </p>
      <p>
        <code className="block rounded-lg bg-control p-3 break-all select-all">{login.callback}</code>
      </p>
      <p>
        {t('sync.import.settings', { id: app.settings[0], secret: app.settings[1] })}{' '}
        <a href={GUIDE} target="_blank" rel="noopener noreferrer" className={LINK}>
          {t('sync.import.guide')}
        </a>
      </p>
    </div>
  )
}


export function ImportPanel({ service, onDone }: { service: Source; onDone: () => void }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const start = useStartImport()
  const login = useStartLogin()
  const { user: byUser, file: accept, login: byLogin } = SERVICES[service]
  const methods: Method[] = []
  if (byUser) methods.push('user')
  if (accept) methods.push('file')
  if (byLogin) methods.push('login')
  const [method, setMethod] = useState<Method>(methods[0])
  const [user, setUser] = useState('')
  const [file, setFile] = useState<File>()
  const [mode, setMode] = useState<ImportMode>('new')
  const [frequency, setFrequency] = useState<Frequency>('once')
  const [time, setTime] = useState('03:00')
  const help = useId()
  const registered = useImports().data?.logins.find((one) => one.service === service)
  const fromFile = method === 'file'
  const loggingIn = method === 'login'
  const notSetUp = loggingIn && registered && !registered.ready
  const tooLarge = fromFile && !!file && file.size > MAX_BYTES
  // Depois do endereço recebido, o navegador ainda está a caminho.
  const busy = start.isPending || login.isPending || login.isSuccess

  function send(event: FormEvent) {
    event.preventDefault()
    if (tooLarge) return
    if (loggingIn) {
      login.mutate({ service: service as LoginService, mode, frequency, time })
      return
    }
    start.mutate(
      {
        service: service as ImportService,
        mode,
        // Um arquivo é lido uma vez só.
        frequency: fromFile ? 'once' : frequency,
        time,
        ...(fromFile ? { file } : { user: user.trim() }),
      },
      {
        onSuccess: ({ outcome }) => {
          notify(t(`sync.import.${outcome}`, { name: sourceName(t, service) }))
          onDone()
        },
      },
    )
  }

  const failed = loggingIn ? login.error : start.error
  const refusal = tooLarge
    ? 'too_large'
    : failed instanceof ImportRefused
      ? failed.reason
      : failed && !(failed instanceof SessionExpired)
        ? 'other'
        : null

  return (
    <form onSubmit={send} className="flex flex-col gap-3">
      {methods.length > 1 && (
        <label className={LABEL}>
          {t('sync.import.method')}
          <select
            value={method}
            onChange={(event) => {
              setMethod(event.target.value as Method)
              setFile(undefined)
              start.reset()
              login.reset()
            }}
            className={FIELD}
          >
            {methods.map((one) => (
              <option key={one} value={one}>
                {t(`sync.import.${METHODS[one]}`)}
              </option>
            ))}
          </select>
        </label>
      )}

      {notSetUp ? (
        <NotSetUp login={registered} />
      ) : (
        <>
          <p id={help} className="text-sm text-soft">
            {t(`sync.import.help.${service}.${method}` as 'sync.import.help.trakt.user')}{' '}
            {service === 'yamtrack' && (
              <a href={`${GUIDE}#yamtrack-csv-format`} target="_blank" rel="noopener noreferrer" className={LINK}>
                {t('sync.import.format')}
              </a>
            )}
          </p>

          {fromFile && (
            <label className={LABEL}>
              {t('sync.import.file')}
              <input
                type="file"
                accept={accept}
                aria-describedby={help}
                onChange={(event) => setFile(event.target.files?.[0])}
                className="w-full rounded-lg bg-control p-2 text-sm file:mr-3 file:h-9 file:rounded-md file:border-0 file:bg-panel file:px-3 file:font-semibold"
              />
            </label>
          )}
          {method === 'user' && (
            <label className={LABEL}>
              {t(service === 'kitsu' ? 'sync.import.userOrId' : 'sync.import.user')}
              <input
                required
                maxLength={100}
                autoComplete="off"
                spellCheck={false}
                aria-describedby={help}
                value={user}
                onChange={(event) => setUser(event.target.value)}
                className={FIELD}
              />
            </label>
          )}

          <label className={LABEL}>
            {t('sync.import.mode')}
            <select value={mode} onChange={(event) => setMode(event.target.value as ImportMode)} className={FIELD}>
              <option value="new">{t('sync.import.modes.new')}</option>
              <option value="overwrite">{t('sync.import.modes.overwrite')}</option>
            </select>
          </label>

          {!fromFile && (
            <div className="flex flex-wrap gap-3">
              <label className={`${LABEL} min-w-40 flex-1`}>
                {t('sync.import.frequency')}
                <select value={frequency} onChange={(event) => setFrequency(event.target.value as Frequency)} className={FIELD}>
                  <option value="once">{t('sync.import.frequencies.once')}</option>
                  <option value="daily">{t('sync.import.frequencies.daily')}</option>
                  <option value="2days">{t('sync.import.frequencies.2days')}</option>
                </select>
              </label>
              {frequency !== 'once' && (
                <label className={LABEL}>
                  {t('sync.import.time')}
                  <input type="time" required value={time} onChange={(event) => setTime(event.target.value)} className={FIELD} />
                </label>
              )}
            </div>
          )}

          {refusal && (
            <p role="alert" className="text-sm font-semibold">
              {t(`sync.import.refused.${refusal}`)}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || (fromFile && !file)}
            className={`${PRIMARY} self-start disabled:opacity-60`}
          >
            {loggingIn
              ? t(busy ? 'sync.import.leaving' : 'sync.import.logIn', { name: sourceName(t, service) })
              : t(busy ? 'sync.import.sending' : 'sync.grid.import')}
          </button>
        </>
      )}
    </form>
  )
}
