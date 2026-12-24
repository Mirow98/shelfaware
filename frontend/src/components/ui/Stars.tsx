// Dez estrelas, com meias: tocar, deslizar ou usar as setas. É um só controle.
import { Star } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatScore, stepScore } from '../title'

const COUNT = 10
/** Soltar além disto, acima ou abaixo das estrelas, desiste. */
const AWAY = 48
const clamp = (score: number) => Math.min(COUNT, Math.max(0.5, score))

type Props = {
  value: number | null
  label: string
  onChoose: (score: number) => void
  /** Esc sem nada escolhido. */
  onCancel?: () => void
  autoFocus?: boolean
  /** O que fica acima das estrelas e acompanha o dedo. */
  head?: (shown: number | null) => ReactNode
  className?: string
}

export function Stars({ value, label, onChoose, onCancel, autoFocus, head, className = '' }: Props) {
  const { t, i18n } = useTranslation()
  // O que está sob o dedo ou nas setas, ainda não gravado.
  const [draft, setDraft] = useState<number | null>(null)
  const dragging = useRef(false)
  const track = useRef<HTMLDivElement>(null)
  const shown = draft ?? value

  useEffect(() => {
    if (autoFocus) track.current?.focus()
  }, [autoFocus])

  const end = () => {
    dragging.current = false
    setDraft(null)
  }
  const choose = (score: number) => {
    end()
    if (score !== value) onChoose(score)
  }

  /** A nota sob o ponteiro; nula quando ele saiu de perto. */
  const under = ({ clientX, clientY }: PointerEvent) => {
    const box = track.current!.getBoundingClientRect()
    if (clientY < box.top - AWAY || clientY > box.bottom + AWAY) return null
    return clamp(Math.ceil(((clientX - box.left) / box.width) * COUNT * 2) / 2)
  }

  const press = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key] as 1 | -1 | undefined
    if (by) setDraft(clamp(stepScore(shown ?? (by > 0 ? 0 : 1), by)))
    else if (event.key === 'Home') setDraft(0.5)
    else if (event.key === 'End') setDraft(COUNT)
    else if (event.key === 'Enter' || event.key === ' ') {
      if (draft !== null) choose(draft)
    } else if (event.key === 'Escape') {
      if (draft === null) {
        if (!onCancel) return
        onCancel()
      } else end()
      event.stopPropagation()
    } else return
    event.preventDefault()
  }

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      {head?.(shown)}
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0.5}
        aria-valuemax={COUNT}
        aria-valuenow={shown ?? 0.5}
        aria-valuetext={shown === null ? t('library.unrated') : t('stars.value', { score: formatScore(shown, i18n.language) })}
        // Com algo por gravar, Esc desfaz a escolha antes de fechar o painel.
        data-draft={draft !== null || undefined}
        onKeyDown={press}
        onBlur={() => !dragging.current && setDraft(null)}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.focus({ preventScroll: true })
          event.currentTarget.setPointerCapture?.(event.pointerId)
          dragging.current = true
          setDraft(under(event))
        }}
        onPointerMove={(event) => dragging.current && setDraft(under(event))}
        onPointerUp={(event) => {
          if (!dragging.current) return
          const score = under(event)
          if (score === null) end()
          else choose(score)
        }}
        onPointerCancel={end}
        // Deslizar aqui não rola a página nem o painel.
        className="flex h-11 w-full max-w-[22rem] cursor-pointer touch-none rounded-lg select-none"
      >
        {Array.from({ length: COUNT }, (_, index) => {
          const fill = shown === null || shown <= index ? 0 : shown >= index + 1 ? 1 : 0.5
          return (
            <span key={index} aria-hidden="true" data-fill={fill} className="grid min-w-0 flex-1 place-items-center">
              <span className="relative block aspect-square w-full max-w-6">
                <Star className="size-full opacity-45" />
                {fill > 0 && (
                  <Star
                    fill="currentColor"
                    className="absolute inset-0 size-full"
                    style={{ clipPath: `inset(0 ${(1 - fill) * 100}% 0 0)` }}
                  />
                )}
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}
