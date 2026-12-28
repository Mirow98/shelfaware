// Os dois sentidos com o Letterboxd (spec 0023): o .zip que vem, o CSV que vai.
import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Download, ExternalLink, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { HttpError, SessionExpired } from '../../app/session'
import { letterboxdFile, useLetterboxdExport, useLetterboxdUpload, type ExportOptions } from '../../app/sync'
import { PRIMARY, SECONDARY } from './shared'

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

export function LetterboxdImport() {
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
    <section aria-label={t('sync.letterboxd.importTitle')} className="flex flex-col gap-3">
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

/** Um arquivo da exportação: quanto leva, baixar e enviar. */
function ExportFile({
  name,
  about,
  content,
  parts,
  label,
  options,
  send,
  sendLabel,
}: {
  name: string
  about: string
  content: 'films' | 'watchlist'
  parts: number
  label: string
  options: ExportOptions
  send: string
  sendLabel: string
}) {
  const { t } = useTranslation()
  const part = (index: number) => t('sync.letterboxd.part', { part: index + 1, total: parts })

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg bg-bg p-3">
      <div className="min-w-40 flex-1">
        <p className="font-bold">{name}</p>
        <p className="text-sm text-quiet">{about}</p>
      </div>
      {/* Só há mais de um quando passa do que o Letterboxd aceita. */}
      {Array.from({ length: parts }, (_, index) => (
        <a
          key={index}
          href={letterboxdFile(content, index + 1, options)}
          download
          aria-label={parts > 1 ? `${label} · ${part(index)}` : label}
          className={`${PRIMARY} flex items-center gap-2`}
        >
          <Download size={16} aria-hidden="true" />
          {parts > 1 ? `${t('sync.letterboxd.download')} · ${part(index)}` : t('sync.letterboxd.download')}
        </a>
      ))}
      <a
        href={send}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={sendLabel}
        className={`${SECONDARY} flex items-center gap-2`}
      >
        {t('sync.letterboxd.send')}
        <ExternalLink size={16} aria-hidden="true" />
      </a>
    </li>
  )
}

export function LetterboxdExport() {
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

  const left = found ? found.left_anime + found.left_manual : 0
  const notices = (found?.crowded.length ?? 0) + (left > 0 ? 1 : 0)

  return (
    <section aria-label={t('sync.letterboxd.exportTitle')} className="flex flex-col gap-3">
      <p className="text-sm text-soft">{t('sync.letterboxd.exportAbout')}</p>
      {!found ? (
        <p className="text-sm text-quiet">{t('common.loading')}</p>
      ) : !found.parts && !found.watchlist_parts ? (
        <p className="text-sm">{t('sync.letterboxd.nothing')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {found.parts > 0 && (
            <ExportFile
              name={t('sync.letterboxd.watched')}
              about={[
                t('sync.letterboxd.films', { count: found.films }),
                found.diary > 0 && t('sync.letterboxd.diary', { count: found.diary }),
              ]
                .filter(Boolean)
                .join(' · ')}
              content="films"
              parts={found.parts}
              label={t('sync.letterboxd.downloadFilms')}
              options={options}
              send="https://letterboxd.com/import/"
              sendLabel={t('sync.letterboxd.sendFilms')}
            />
          )}
          {found.watchlist_parts > 0 && (
            <ExportFile
              name={t('sync.letterboxd.watchlist')}
              about={t('sync.letterboxd.wanted', { count: found.watchlist })}
              content="watchlist"
              parts={found.watchlist_parts}
              label={t('sync.letterboxd.downloadWatchlist', { total: found.watchlist })}
              options={options}
              send="https://letterboxd.com/watchlist/"
              sendLabel={t('sync.letterboxd.sendWatchlist')}
            />
          )}
        </ul>
      )}
      <fieldset>
        <legend className="text-sm font-bold">{t('sync.letterboxd.options')}</legend>
        {option('dates', t('sync.letterboxd.dates'))}
        {options.dates && option('tags', t('sync.letterboxd.tags'))}
        {option('notes', t('sync.letterboxd.notesOption'))}
      </fieldset>
      {notices > 0 && (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
            {t('sync.letterboxd.notices', { count: notices })}
          </summary>
          <ul className="flex list-disc flex-col gap-1 pb-1 pl-5 text-soft">
            {found?.crowded.map((one) => (
              <li key={one.day}>
                {t('sync.letterboxd.crowded', { count: one.count, day: formatDay(one.day, i18n.language) })}
              </li>
            ))}
            {found && left > 0 && (
              <li>{t('sync.letterboxd.left', { anime: found.left_anime, manual: found.left_manual })}</li>
            )}
          </ul>
        </details>
      )}
      <p className="flex gap-2 rounded-lg bg-warn-bg p-3 text-sm text-warn">
        <TriangleAlert size={18} aria-hidden="true" className="flex-none" />
        {t('sync.letterboxd.warning')}
      </p>
    </section>
  )
}
