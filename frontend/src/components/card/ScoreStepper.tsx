import { Check, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatScore, stepScore } from '../title'

/** Sem nota ainda, os botões partem daqui. */
const START = 7

type Props = {
  value: number | null
  onSave: (score: number) => void
  /** Cor e tamanho dos botões: sobre a capa são menores. */
  button: string
  autoFocus?: boolean
}

export function ScoreStepper({ value, onSave, button, autoFocus }: Props) {
  const { t, i18n } = useTranslation()
  const [draft, setDraft] = useState(value ?? START)
  const first = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (autoFocus) first.current?.focus()
  }, [autoFocus])

  const down = () => setDraft(stepScore(draft, -1))
  const up = () => setDraft(stepScore(draft, 1))

  return (
    <>
      <button type="button" aria-label={t('card.lower')} onClick={down} className={button}>
        <Minus size={17} aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-8 flex-none self-center text-center text-[15px] font-bold tabular-nums">
        {formatScore(draft, i18n.language)}
      </span>
      <button ref={first} type="button" aria-label={t('card.raise')} onClick={up} className={button}>
        <Plus size={17} aria-hidden="true" />
      </button>
      <button type="button" aria-label={t('card.saveScore')} onClick={() => onSave(draft)} className={button}>
        <Check size={17} aria-hidden="true" />
      </button>
    </>
  )
}
