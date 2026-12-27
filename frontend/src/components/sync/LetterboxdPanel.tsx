// Os dois sentidos com o Letterboxd (spec 0023): o .zip que vem, o CSV que vai.
import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { HttpError, SessionExpired } from '../../app/session'
import { letterboxdFile, useLetterboxdExport, useLetterboxdUpload, type ExportOptions } from '../../app/sync'
import { HEADING, PRIMARY, SECONDARY } from './shared'

// O mesmo limite do servidor: não vale mandar o que ele vai recusar.
const MAX_BYTES = 10 * 1024 * 1024
const REASONS = ['format', 'empty', 'too_large', 'too_many_rows'] as const
const LINK = 'flex min-h-11 items-center gap-2 self-start text-sm font-semibold underline'
const OPTION = 'flex min-h-11 items-center gap-3 text-sm'

function Outside({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      <ExternalLink size={16} aria-hidden="true" />
      {children}
    </a>
  )
}

function Import() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const upload = useLetterboxdUpload()
  const [name, setName] = useState('')
  const [tooLarge, setTooLarge] = useState(false)

  const pick = (file: File | undefined) => {
    if (!file) return
    setName(file.name)
    setTooLarge(file.size > MAX_BYTES)
    upload.reset()
    if (file.size > MAX_BYTES) return
    upload.mutate(file, {
      onSuccess: ({ batch }) => void navigate({ to: '/sincronizacao', search: { batch: batch.id } }),
    })
  }

  const reason = upload.error instanceof HttpError ? upload.error.reason : undefined
  const failed = tooLarge
    ? t('sync.letterboxd.error.too_large')
    : upload.error && !(upload.error instanceof SessionExpired)
      ? t(`sync.letterboxd.error.${REASONS.find((one) => one === reason) ?? 'other'}`)
      : null

  return (
    <section aria-labelledby="letterboxd-import" className="flex flex-col gap-3">
      <h2 id="letterboxd-import" className={HEADING}>
        {t('sync.letterboxd.importTitle')}
      </h2>
      <ol className="list-decimal pl-5 text-sm text-soft">
        <li>{t('sync.letterboxd.step1')}</li>
        <li>{t('sync.letterboxd.step2')}</li>
        <li>{t('sync.letterboxd.step3')}</li>
      </ol>
      <Outside href="https://letterboxd.com/settings/data/">{t('sync.letterboxd.link')}</Outside>
      <p className="text-sm text-quiet">{t('sync.letterboxd.notes')}</p>
      <label className={`${PRIMARY} flex cursor-pointer items-center self-start focus-within:outline-2`}>
        <input
          type="file"
          accept=".zip,application/zip"
          disabled={upload.isPending}
          onChange={(event) => {
            pick(event.target.files?.[0])
            // O mesmo arquivo pode ser escolhido de novo, depois de um erro.
            event.target.value = ''
          }}
          className="sr-only"
        />
        {t('sync.letterboxd.pick')}
      </label>
      {upload.isPending && (
        <p role="status" className="text-sm">
          {t('sync.letterboxd.reading', { name })}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm font-semibold">
          {failed}
        </p>
      )}
    </section>
  )
}

/** Um botão por arquivo; só há mais de um quando passa do que o Letterboxd aceita. */
function Downloads({
  content,
  parts,
  label,
  options,
}: {
  content: 'films' | 'watchlist'
  parts: number
  label: string
  options: ExportOptions
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap gap-2">
      {Array.from({ length: parts }, (_, index) => (
        <a
          key={index}
          href={letterboxdFile(content, index + 1, options)}
          download
          className={`${SECONDARY} flex items-center`}
        >
          {parts > 1 ? `${label} · ${t('sync.letterboxd.part', { part: index + 1, total: parts })}` : label}
        </a>
      ))}
    </div>
  )
}

function Export() {
  const { t, i18n } = useTranslation()
  const [options, setOptions] = useState<ExportOptions>({ dates: true, tags: true, notes: false })
  const found = useLetterboxdExport(options).data

  const option = (key: keyof ExportOptions, label: string) => (
    <label className={OPTION}>
      <input
        type="checkbox"
        checked={options[key]}
        onChange={(event) => setOptions({ ...options, [key]: event.target.checked })}
        className="size-5"
      />
      {label}
    </label>
  )

  return (
    <section aria-labelledby="letterboxd-export" className="flex flex-col gap-3 border-t border-board pt-4">
      <h2 id="letterboxd-export" className={HEADING}>
        {t('sync.letterboxd.exportTitle')}
      </h2>
      <p className="text-sm text-soft">{t('sync.letterboxd.exportAbout')}</p>
      <fieldset>
        {option('dates', t('sync.letterboxd.dates'))}
        {options.dates && option('tags', t('sync.letterboxd.tags'))}
        {option('notes', t('sync.letterboxd.notesOption'))}
      </fieldset>
      {!found ? (
        <p className="text-sm text-quiet">{t('common.loading')}</p>
      ) : !found.parts && !found.watchlist_parts ? (
        <p className="text-sm">{t('sync.letterboxd.nothing')}</p>
      ) : (
        <>
          <p className="text-sm">
            {t('sync.letterboxd.films', { count: found.films })}
            {found.diary > 0 && ` · ${t('sync.letterboxd.diary', { count: found.diary })}`}
          </p>
          {found.left_anime + found.left_manual > 0 && (
            <p className="text-sm text-quiet">
              {t('sync.letterboxd.left', { anime: found.left_anime, manual: found.left_manual })}
            </p>
          )}
          {found.crowded.map((one) => (
            <p key={one.day} className="text-sm font-semibold">
              {t('sync.letterboxd.crowded', { count: one.count, day: formatDay(one.day, i18n.language) })}
            </p>
          ))}
          <p className="text-sm text-soft">{t('sync.letterboxd.warning')}</p>
          {found.parts > 0 && (
            <>
              <Downloads content="films" parts={found.parts} label={t('sync.letterboxd.downloadFilms')} options={options} />
              <Outside href="https://letterboxd.com/import/">{t('sync.letterboxd.sendFilms')}</Outside>
            </>
          )}
          {found.watchlist_parts > 0 && (
            <>
              <Downloads
                content="watchlist"
                parts={found.watchlist_parts}
                label={t('sync.letterboxd.downloadWatchlist', { total: found.watchlist })}
                options={options}
              />
              <Outside href="https://letterboxd.com/watchlist/">{t('sync.letterboxd.sendWatchlist')}</Outside>
            </>
          )}
        </>
      )}
    </section>
  )
}

export function LetterboxdPanel() {
  return (
    <div className="flex flex-col gap-5">
      <Import />
      <Export />
    </div>
  )
}
