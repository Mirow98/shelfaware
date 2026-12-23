// Antes de gravar uma nova vez: quando foi?
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Title } from '../title'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { DateInput } from './DateInput'
import { nowValue, SAVE } from './fields'

type Props = {
  title: Title
  question: string
  time: boolean
  /** `undefined` é "agora" (ninguém mexeu); `null`, sem data. */
  onConfirm: (date: string | null | undefined) => void
  onClose: () => void
}

export function WhenDialog({ title, question, time, onConfirm, onClose }: Props) {
  const { t } = useTranslation()
  const [date, setDate] = useState(() => nowValue(time))
  const [touched, setTouched] = useState(false)

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel title={title.title} description={question} closeLabel={t('common.close')}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onClose()
            onConfirm(touched ? date || null : undefined)
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          <DateInput
            label={t('again.date')}
            time={time}
            value={date}
            onChange={(value) => {
              setDate(value)
              setTouched(true)
            }}
          />
          <button type="submit" className={SAVE}>
            {t('again.confirm')}
          </button>
        </form>
      </DialogPanel>
    </DialogRoot>
  )
}
