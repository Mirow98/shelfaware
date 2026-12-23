import { DialogPanel, DialogRoot } from './dialog'

type Props = {
  open: boolean
  title: string
  description: string
  confirm: string
  cancel: string
  closeLabel: string
  onConfirm: () => void
  onClose: () => void
}

/** Pergunta antes de uma gravação que mexe em muita coisa. */
export function ConfirmDialog({ open, title, description, confirm, cancel, closeLabel, onConfirm, onClose }: Props) {
  return (
    <DialogRoot open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPanel title={title} description={description} closeLabel={closeLabel}>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              onClose()
              onConfirm()
            }}
            className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
          >
            {confirm}
          </button>
          <button type="button" onClick={onClose} className="h-11 rounded-lg bg-control px-4 text-sm font-semibold">
            {cancel}
          </button>
        </div>
      </DialogPanel>
    </DialogRoot>
  )
}
