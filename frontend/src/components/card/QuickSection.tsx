import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuickAction } from '../../app/record'
import { NumberInput } from '../ui/NumberInput'
import { asksAmount, QUICK_ICONS } from './quick'

const MAIN = 'flex h-11 flex-none items-center justify-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar aria-disabled:opacity-60'

type Props = {
  kind: QuickAction
  busy: boolean
  /** Aberto pelo botão da barra: o foco já cai no campo. */
  focus: boolean
  onRecord: (amount?: number) => void
}

export function QuickSection({ kind, busy, focus, onRecord }: Props) {
  const { t } = useTranslation()
  const [hours, setHours] = useState('')
  const [minutes, setMinutes] = useState('')
  const [pages, setPages] = useState('')
  const first = useRef<HTMLInputElement>(null)
  const Icon = QUICK_ICONS[kind]
  const label = t(`quick.label.${kind}`)

  useEffect(() => {
    if (focus) first.current?.focus()
  }, [focus])

  const button = (
    <button type="submit" aria-disabled={busy} className={MAIN}>
      <Icon size={18} aria-hidden="true" />
      {busy ? t('card.saving') : label}
    </button>
  )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!asksAmount(kind)) return onRecord()
    const amount = kind === 'hours' ? Number(hours || 0) * 60 + Number(minutes || 0) : Number(pages || 0)
    if (amount > 0) onRecord(amount)
  }

  return (
    <form onSubmit={submit} aria-label={label} className="flex flex-none flex-col gap-3">
      {kind === 'hours' && (
        <div className="flex gap-2">
          <NumberInput ref={first} label={t('quick.hours')} value={hours} onChange={setHours} />
          <NumberInput label={t('quick.minutes')} value={minutes} onChange={setMinutes} max={59} jump={5} />
        </div>
      )}
      {kind === 'pages' && <NumberInput ref={first} label={t('quick.pages')} value={pages} onChange={setPages} />}
      {button}
    </form>
  )
}
