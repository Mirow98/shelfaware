// Onde o histórico entra: as instruções, o arquivo e o que ele deixa em dúvida.
import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNotify } from '../../app/notify'
import { HttpError, SessionExpired } from '../../app/session'
import { useUpload, type DateOrder, type Upload } from '../../app/sync'
import { formatDay } from '../../app/format'
import { CARD, HEADING, PRIMARY } from './shared'

// O mesmo limite do servidor: não vale mandar o que ele vai recusar.
const MAX_BYTES = 10 * 1024 * 1024
const REASONS = ['zip', 'too_large', 'format', 'empty', 'too_many_rows'] as const

export function UploadCard() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const notify = useNotify()
  const upload = useUpload()
  const [sent, setSent] = useState<Upload | null>(null)
  const [profiles, setProfiles] = useState<string[]>([])
  const [dateOrder, setDateOrder] = useState<DateOrder | ''>('')
  const [tooLarge, setTooLarge] = useState(false)
  const [over, setOver] = useState(false)

  const send = (next: Upload) => {
    setSent(next)
    upload.mutate(next, {
      onSuccess: (answer) => {
        if (!answer.batch) return
        if (answer.unreadable_lines.length) {
          notify(t('sync.upload.unreadable', { lines: answer.unreadable_lines.join(', ') }))
        }
        void navigate({ to: '/sincronizacao', search: { batch: answer.batch.id } })
      },
    })
  }

  const pick = (file: File | undefined) => {
    if (!file) return
    setProfiles([])
    setDateOrder('')
    setTooLarge(file.size > MAX_BYTES)
    if (file.size > MAX_BYTES) {
      upload.reset()
      return
    }
    send({ file, profiles: [] })
  }

  const question = upload.data?.needs
  const reason = upload.error instanceof HttpError ? upload.error.reason : undefined
  const known = REASONS.find((one) => one === reason)
  const failed = tooLarge
    ? t('sync.upload.error.too_large')
    : upload.error && !(upload.error instanceof SessionExpired)
      ? t(`sync.upload.error.${known ?? 'other'}`)
      : null

  return (
    <section aria-labelledby="sync-upload" className={`${CARD} flex flex-col gap-3`}>
      <h2 id="sync-upload" className={HEADING}>
        {t('sync.upload.title')}
      </h2>
      <ol className="list-decimal pl-5 text-sm text-soft">
        <li>{t('sync.upload.step1')}</li>
        <li>{t('sync.upload.step2')}</li>
        <li>{t('sync.upload.step3')}</li>
      </ol>
      <a
        href="https://www.netflix.com/viewingactivity"
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-11 items-center gap-2 self-start text-sm font-semibold underline"
      >
        <ExternalLink size={16} aria-hidden="true" />
        {t('sync.upload.link')}
      </a>
      <p className="text-sm text-quiet">{t('sync.upload.notes')}</p>

      <label
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          if (!upload.isPending) pick(event.dataTransfer.files[0])
        }}
        className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-4 text-center focus-within:outline-2 focus-within:outline-ink ${over ? 'border-ink bg-control' : 'border-board'}`}
      >
        <input
          type="file"
          accept=".csv,.zip,text/csv"
          disabled={upload.isPending}
          onChange={(event) => {
            pick(event.target.files?.[0])
            // O mesmo arquivo pode ser escolhido de novo, depois de um erro.
            event.target.value = ''
          }}
          className="sr-only"
        />
        <span className="font-bold">{t('sync.upload.pick')}</span>
        <span className="text-sm text-quiet">{t('sync.upload.drop')}</span>
      </label>

      {upload.isPending && sent && (
        <p role="status" className="text-sm">
          {t('sync.upload.reading', { name: sent.file.name })}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm font-semibold">
          {failed}
        </p>
      )}

      {question && sent && !upload.isPending && !tooLarge && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            send({
              file: sent.file,
              profiles: question === 'profiles' ? profiles : sent.profiles,
              dateOrder: question === 'date_order' ? dateOrder || undefined : sent.dateOrder,
            })
          }}
          className="flex flex-col gap-3"
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 font-bold">
              {t(question === 'profiles' ? 'sync.upload.whichProfiles' : 'sync.upload.whichOrder')}
            </legend>
            {question === 'profiles' &&
              upload.data?.profiles.map((profile) => (
                <label key={profile} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={profiles.includes(profile)}
                    onChange={(event) =>
                      setProfiles(
                        event.target.checked ? [...profiles, profile] : profiles.filter((one) => one !== profile),
                      )
                    }
                    className="size-5"
                  />
                  {profile}
                </label>
              ))}
            {question === 'date_order' &&
              upload.data?.date_orders.map((order) => (
                <label key={order.value} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name="date-order"
                    checked={dateOrder === order.value}
                    onChange={() => setDateOrder(order.value)}
                    className="size-5 flex-none"
                  />
                  <span>
                    <span className="block font-semibold">{t(`sync.upload.order.${order.value}`)}</span>
                    <span className="block text-quiet">
                      {order.examples
                        .filter((example) => example.date)
                        .map((example) => `${example.written} = ${formatDay(example.date, i18n.language)}`)
                        .join(' · ')}
                    </span>
                  </span>
                </label>
              ))}
          </fieldset>
          <button
            type="submit"
            disabled={question === 'profiles' ? !profiles.length : !dateOrder}
            className={`${PRIMARY} self-start disabled:opacity-60`}
          >
            {t('sync.upload.send')}
          </button>
        </form>
      )}
    </section>
  )
}
