import { Package } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTidyQueue, useUnplayed } from '../app/queue'
import { DialogPanel, DialogRoot } from './ui/dialog'

/** Na fila filtrada: tirar dela, de uma vez, o que nunca foi jogado. */
export function TidyQueue({ className }: { className: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const count = useUnplayed(true).data?.count ?? 0
  const tidy = useTidyQueue()
  if (!count) return null

  return (
    <>
      <button type="button" disabled={tidy.isPending} onClick={() => setOpen(true)} className={className}>
        <Package size={16} aria-hidden="true" />
        {t('tidy.action')}
      </button>
      <DialogRoot open={open} onOpenChange={setOpen}>
        <DialogPanel title={t('tidy.action')} description={t('tidy.ask', { count })} closeLabel={t('common.close')}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                tidy.mutate()
              }}
              className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
            >
              {t('tidy.confirm', { count })}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-lg bg-control px-4 text-sm font-semibold">
              {t('common.cancel')}
            </button>
          </div>
        </DialogPanel>
      </DialogRoot>
    </>
  )
}
