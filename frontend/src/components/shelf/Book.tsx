import type { MouseEventHandler } from 'react'
import { useTranslation } from 'react-i18next'
import { MediaIcon } from '../icons'
import { coverColors } from '../media'
import { isSong, type Shelved } from '../music/song'
import { face } from '../title'

type Props = {
  title: Shelved
  height: number
  selected: boolean
  onOpen: () => void
  onMove: MouseEventHandler
  onLeave: () => void
}

/** Um título visto pela lombada, com as cores tiradas da capa. */
export function Book({ title: of, height, selected, onOpen, onMove, onLeave }: Props) {
  const { t } = useTranslation()
  const title = isSong(of) ? of : face(of)
  const { background, accent, text } = coverColors(title)

  return (
    <button
      type="button"
      aria-label={t(title.favorite ? 'shelf.openFavorite' : 'shelf.open', { title: title.title })}
      aria-pressed={selected}
      title={title.title}
      onClick={onOpen}
      onFocus={onOpen}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className="group block w-full px-px focus-visible:outline-none"
      style={{ height }}
    >
      <span
        className={`${title.favorite ? 'foil-spine ' : ''}flex size-full flex-col items-center justify-between gap-2 overflow-hidden rounded-t py-3 outline-ink transition-transform group-hover:-translate-y-1 group-aria-pressed:-translate-y-2.5 group-aria-pressed:outline-2 group-aria-pressed:-outline-offset-2 group-focus-visible:outline-2 group-focus-visible:-outline-offset-2`}
        style={{ background, color: text, boxShadow: `inset 5px 0 0 ${accent}` }}
      >
        <span className="min-h-0 overflow-hidden pl-[5px] text-[17px] font-extrabold text-ellipsis whitespace-nowrap [font-stretch:76%] [writing-mode:vertical-rl]">
          {title.title}
        </span>
        <MediaIcon type={title.media_type} size={17} className="ml-[5px] flex-none" />
      </span>
    </button>
  )
}
