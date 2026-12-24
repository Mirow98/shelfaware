// As estrelas de um card: num painel pequeno ao lado da capa, sem passar por cima dela.
import * as Dialog from '@radix-ui/react-dialog'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { keepOpenForNotice } from '../../app/notify'
import { formatScore } from '../title'
import { keepOpenForDraft } from '../ui/draft'
import { Stars } from '../ui/Stars'

const WIDTH = 288
const GAP = 6
const EDGE = 8

type Props = {
  label: string
  value: number | null
  /** A barra sobre a capa: o painel fica logo abaixo dela, ou acima da capa. */
  anchor: RefObject<HTMLElement | null>
  onSave: (score: number) => void
  onClose: () => void
  /** Onde o foco estava. */
  onReturnFocus: () => void
}

export function ScorePopover({ label, value, anchor, onSave, onClose, onReturnFocus }: Props) {
  const { t, i18n } = useTranslation()
  const [panel, setPanel] = useState<HTMLDivElement | null>(null)
  const [at, setAt] = useState({ top: 0, left: 0 })
  const chosen = useRef(false)

  useLayoutEffect(() => {
    if (!panel) return
    const place = () => {
      const bar = anchor.current!.getBoundingClientRect()
      const cover = anchor.current!.parentElement!.getBoundingClientRect()
      const height = panel.offsetHeight
      const below = bar.bottom + GAP
      setAt({
        top: below + height <= window.innerHeight - EDGE ? below : Math.max(EDGE, cover.top - GAP - height),
        left: Math.max(EDGE, Math.min(bar.left + (bar.width - WIDTH) / 2, window.innerWidth - WIDTH - EDGE)),
      })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [panel, anchor])

  return (
    <Dialog.Root open modal={false} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          ref={setPanel}
          aria-describedby={undefined}
          data-panel
          style={{ ...at, width: WIDTH }}
          onEscapeKeyDown={keepOpenForDraft}
          onInteractOutside={keepOpenForNotice}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // Fechado por fora, o foco fica onde a pessoa o pôs.
            if (chosen.current || document.activeElement === document.body) onReturnFocus()
          }}
          className="fixed z-50 rounded-xl bg-control p-3 text-ink shadow-2xl"
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <Stars
            value={value}
            label={label}
            autoFocus
            onChoose={(score) => {
              chosen.current = true
              onSave(score)
            }}
            head={(shown) => (
              <p aria-hidden="true" className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                {t('card.scoreLabel')}
                <span className="text-base font-bold tabular-nums">{shown === null ? '–' : formatScore(shown, i18n.language)}</span>
              </p>
            )}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
