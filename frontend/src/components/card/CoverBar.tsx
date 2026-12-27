import { Check, Ellipsis, Heart, Star } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DialogTrigger } from '../ui/dialog'
import { ScorePopover } from './ScorePopover'

const ROUND = 'grid place-items-center rounded-full bg-black/75 text-ink hover:bg-black aria-disabled:opacity-60'
// Com mouse ou teclado são três botões sobre a capa: encolhem com ela.
const SMALL = `${ROUND} aspect-square max-w-9 min-w-0 flex-1`
const HOVER_ONLY = `${SMALL} [@media(hover:none)]:hidden`

type Props = {
  /** O nome que os botões dizem. */
  name: string
  favorite: boolean
  score: number | null
  onFavorite: () => void
  onScore: (score: number | null) => void
  /** Só nas músicas: marcar como ouvida, à mão também no toque. */
  heard?: { label: string; done: boolean; busy: boolean; onHear: () => void }
}

/**
 * A barra sobre a capa: nota, favorito e o "⋯" que abre o painel (quem usa a
 * barra põe o painel no mesmo `DialogRoot`). Com mouse ou teclado ela aparece
 * sobre o card; no toque ficam só o "⋯" e, nas músicas, o "ouvi", sempre à vista.
 */
export function CoverBar({ name, favorite, score, onFavorite, onScore, heard }: Props) {
  const { t } = useTranslation()
  const [scoring, setScoring] = useState(false)
  const star = useRef<HTMLButtonElement>(null)
  const bar = useRef<HTMLDivElement>(null)

  return (
    <>
      <div
        ref={bar}
        className={`absolute inset-x-0 bottom-0 flex justify-end gap-0.5 p-1.5 [@media(hover:hover)]:px-0.5 [@media(hover:hover)]:justify-center [@media(hover:hover)]:bg-linear-to-t [@media(hover:hover)]:from-black/80 [@media(hover:hover)]:pt-8 [@media(hover:hover)]:pb-2.5 [@media(hover:hover)]:transition-opacity ${
          scoring
            ? ''
            : '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-has-[:focus-visible]:opacity-100'
        }`}
      >
        {heard && (
          <button
            type="button"
            aria-label={heard.label}
            title={heard.label}
            aria-disabled={heard.busy}
            onClick={heard.onHear}
            className={`${ROUND} mr-auto size-11 [@media(hover:hover)]:mr-0 [@media(hover:hover)]:aspect-square [@media(hover:hover)]:h-auto [@media(hover:hover)]:w-auto [@media(hover:hover)]:max-w-9 [@media(hover:hover)]:min-w-0 [@media(hover:hover)]:flex-1 ${heard.done ? '!text-music' : ''}`}
          >
            <Check size={18} strokeWidth={heard.done ? 3 : 2} aria-hidden="true" />
          </button>
        )}
        <button
          ref={star}
          type="button"
          aria-label={t('card.scoreOf', { title: name })}
          title={t('card.giveScore')}
          onClick={() => setScoring(true)}
          className={HOVER_ONLY}
        >
          <Star size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-pressed={favorite}
          aria-label={t('card.favoriteOf', { title: name })}
          title={t('card.favorite')}
          onClick={onFavorite}
          className={HOVER_ONLY}
        >
          <Heart size={18} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
        </button>
        <DialogTrigger
          aria-label={t('card.moreOf', { title: name })}
          title={t('card.more')}
          className={`${ROUND} size-11 [@media(hover:hover)]:aspect-square [@media(hover:hover)]:h-auto [@media(hover:hover)]:w-auto [@media(hover:hover)]:max-w-9 [@media(hover:hover)]:min-w-0 [@media(hover:hover)]:flex-1`}
        >
          <Ellipsis size={20} aria-hidden="true" />
        </DialogTrigger>
      </div>
      {scoring && (
        <ScorePopover
          label={t('card.scoreOf', { title: name })}
          value={score}
          anchor={bar}
          onClose={() => setScoring(false)}
          onReturnFocus={() => star.current?.focus()}
          onSave={(next) => {
            setScoring(false)
            onScore(next)
          }}
        />
      )}
    </>
  )
}
