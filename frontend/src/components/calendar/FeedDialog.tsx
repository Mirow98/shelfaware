import { Copy } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNotify } from '../../app/notify'
import { DialogPanel, DialogRoot } from '../ui/dialog'

type Props = { open: boolean; onClose: () => void; url: string }

/** O endereço iCalendar do usuário, para assinar em outro calendário. */
export function FeedDialog({ open, onClose, url }: Props) {
  const { t } = useTranslation()
  const notify = useNotify()
  const field = useRef<HTMLInputElement>(null)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      notify(t('calendar.copied'))
    } catch {
      // Fora de HTTPS o navegador não dá a área de transferência à página.
      field.current?.select()
      notify(t(document.execCommand?.('copy') ? 'calendar.copied' : 'calendar.copyFailed'))
    }
  }

  return (
    <DialogRoot open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPanel title={t('calendar.subscribe')} description={t('calendar.subscribeHint')} closeLabel={t('common.close')}>
        <input
          ref={field}
          readOnly
          value={url}
          aria-label={t('calendar.link')}
          onFocus={(event) => event.target.select()}
          className="h-11 rounded-lg bg-control px-3 text-sm"
        />
        <button
          type="button"
          onClick={() => void copy()}
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-ink font-bold text-sidebar"
        >
          <Copy size={18} aria-hidden="true" />
          {t('calendar.copy')}
        </button>
      </DialogPanel>
    </DialogRoot>
  )
}
