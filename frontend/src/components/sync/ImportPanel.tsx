// O painel de uma importação do Yamtrack: o usuário ou o arquivo, o que fazer com
// o que já existe e quando.
import { useId, useState, type FormEvent } from 'react'
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  ImportRefused,
  useStartImport,
  type Frequency,
  type ImportMode,
  type ImportService,
} from '../../app/imports'
import { useNotify } from '../../app/notify'
import { SessionExpired } from '../../app/session'
import { yamtrackUrl } from '../../app/yamtrack'
import { SERVICES, sourceName } from './services'
import { PRIMARY } from './shared'

const FIELD = 'h-11 w-full rounded-lg bg-control px-3 text-sm [color-scheme:dark]'
const LABEL = 'flex flex-col gap-1 text-sm font-semibold'
// O mesmo limite do servidor: não vale mandar o que ele vai recusar.
const MAX_BYTES = 19 * 1024 * 1024
const GUIDE = 'https://github.com/FuzzyGrim/Yamtrack/wiki/Media-Import-Configuration'

export function ImportPanel({ service, onDone }: { service: ImportService; onDone: () => void }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const start = useStartImport()
  const { user: byUser, file: accept, login } = SERVICES[service]
  const [method, setMethod] = useState<'user' | 'file'>(byUser ? 'user' : 'file')
  const [user, setUser] = useState('')
  const [file, setFile] = useState<File>()
  const [mode, setMode] = useState<ImportMode>('new')
  const [frequency, setFrequency] = useState<Frequency>('once')
  const [time, setTime] = useState('03:00')
  const help = useId()
  const fromFile = method === 'file'
  const tooLarge = fromFile && !!file && file.size > MAX_BYTES

  function send(event: FormEvent) {
    event.preventDefault()
    if (tooLarge) return
    start.mutate(
      {
        service,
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

  const refusal = tooLarge
    ? 'too_large'
    : start.error instanceof ImportRefused
      ? start.error.reason
      : start.error && !(start.error instanceof SessionExpired)
        ? 'other'
        : null

  return (
    <form onSubmit={send} className="flex flex-col gap-3">
      {byUser && accept && (
        <label className={LABEL}>
          {t('sync.import.method')}
          <select
            value={method}
            onChange={(event) => {
              setMethod(event.target.value as 'user' | 'file')
              setFile(undefined)
              start.reset()
            }}
            className={FIELD}
          >
            <option value="user">{t('sync.import.byUser')}</option>
            <option value="file">{t('sync.import.byFile')}</option>
          </select>
        </label>
      )}

      <p id={help} className="text-sm text-soft">
        {t(`sync.import.help.${service}.${method}`)}{' '}
        {service === 'yamtrack' && (
          <a href={`${GUIDE}#yamtrack-csv-format`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            {t('sync.import.format')}
          </a>
        )}
      </p>

      {fromFile ? (
        // A chave troca o campo: um não herda o que foi escrito no outro.
        <label key="file" className={LABEL}>
          {t('sync.import.file')}
          <input
            type="file"
            accept={accept}
            aria-describedby={help}
            onChange={(event) => setFile(event.target.files?.[0])}
            className="w-full rounded-lg bg-control p-2 text-sm file:mr-3 file:h-9 file:rounded-md file:border-0 file:bg-panel file:px-3 file:font-semibold"
          />
        </label>
      ) : (
        <label key="user" className={LABEL}>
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
              <input
                type="time"
                required
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className={FIELD}
              />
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
        disabled={start.isPending || (fromFile && !file)}
        className={`${PRIMARY} self-start disabled:opacity-60`}
      >
        {t(start.isPending ? 'sync.import.sending' : 'sync.grid.import')}
      </button>

      {login && (
        <a href={yamtrackUrl('/settings/import')} className="flex min-h-11 items-center gap-2 self-start text-sm font-semibold underline">
          {t('sync.import.private')}
          <ExternalLink size={16} aria-hidden="true" />
        </a>
      )}
    </form>
  )
}
