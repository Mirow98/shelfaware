// Antes de gravar algo como visto: quando foi?
import { useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { DateInput } from './DateInput'
import { nowValue, SAVE } from './fields'

type Props = {
  heading: string
  question: string
  time: boolean
  /** `null` é sem data. */
  onConfirm: (date: string | null) => void
  onClose: () => void
  /** Onde o foco estava: volta para lá ao fechar. */
  returnTo: RefObject<HTMLElement | null>
  /** O que mais há para escolher, antes da data. */
  children?: ReactNode
}

/** O instante, ao minuto: não depende do fuso de quem usa. */
const instant = () => `${new Date().toISOString().slice(0, 16)}Z`

export function WhenDialog({ heading, question, time, onConfirm, onClose, returnTo, children }: Props) {
  const { t } = useTranslation()
  const [date, setDate] = useState(() => nowValue(time))
  // Sem mexer, vale o momento da confirmação, não o texto do campo.
  const [touched, setTouched] = useState(false)

  const confirm = (chosen: string | null) => {
    onClose()
    onConfirm(chosen)
  }

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel
        title={heading}
        description={question}
        closeLabel={t('common.close')}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (returnTo.current?.isConnected) returnTo.current.focus()
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            confirm(touched ? date || null : instant())
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          {children}
          <DateInput
            label={t('again.date')}
            time={time}
            value={date}
            onChange={(value) => {
              setDate(value)
              setTouched(true)
            }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => confirm(null)}
              className="h-11 flex-1 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected"
            >
              {t('when.none')}
            </button>
            <button type="submit" className={`${SAVE} flex-1`}>
              {t('again.confirm')}
            </button>
          </div>
        </form>
      </DialogPanel>
    </DialogRoot>
  )
}
