import { mediaColor } from '../media'
import { MediaIcon } from '../icons'

export type NumberCard = {
  key: string
  text: string
  /** "11% do tempo"; só quando as mídias são comparadas. */
  share?: string
  /** "2 em novembro". */
  before: string
  /** A mídia do número: dá a cor e o ícone. */
  media: string
  /** Falta quando não há o que destacar. */
  pick?: { on: boolean; label: string; toggle: () => void }
}

export const CARD = 76

export function MonthNumberCard({ card, large }: { card: NumberCard; large: boolean }) {
  const { media, pick } = card
  const square = (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-[5px] text-sidebar ${large ? 'size-8' : 'size-[18px]'}`}
      style={{ backgroundColor: mediaColor(media) }}
    >
      <MediaIcon type={media} size={large ? 19 : 12} />
    </span>
  )
  const body = (
    <>
      {large && square}
      <span className="block min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm leading-[22px] font-bold md:gap-1.5 md:text-[15px]">
          {!large && square}
          <span className="truncate">{card.text}</span>
        </span>
        {card.share && <span className="block truncate text-[13px] leading-[18px] font-semibold text-soft">{card.share}</span>}
        <span className="block truncate text-[13px] leading-[18px] text-quiet">{card.before}</span>
      </span>
    </>
  )
  const shape = 'flex w-full min-w-0 items-center gap-2.5 rounded-lg px-1.5 text-left md:px-2'
  if (!pick) {
    return (
      <div className={`${shape} bg-control/60`} style={{ height: CARD }}>
        {body}
      </div>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={pick.on}
      aria-label={pick.label}
      onClick={pick.toggle}
      className={`${shape} hover:bg-selected ${pick.on ? 'bg-board' : 'bg-control/60'}`}
      style={{ height: CARD, boxShadow: pick.on ? `inset 0 0 0 2px ${mediaColor(media)}` : undefined }}
    >
      {body}
    </button>
  )
}
