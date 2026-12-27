import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useDelayed } from '../../app/useDelayed'
import { Card } from '../Card'
import { CardPlaceholder, Notice } from '../states'
import { isSong, type Shelved } from '../music/song'
import { ShelfSongCard } from '../music/SongCard'
import { keyOf } from '../title'
import { layoutShelf } from './layout'
import type { Menu } from './MediaMenu'
import { SectionFrame, type SectionSize } from './SectionFrame'
import { ShelfRow } from './ShelfRow'
import { rowHeight, rowStyle } from './size'

const PHONE_COVER = 150

type Props<T extends Shelved> = {
  label: string
  icon?: ReactNode
  /** Indefinido enquanto carrega. A estante não sabe de onde os títulos vêm. */
  titles: T[] | undefined
  failed?: boolean
  onRetry?: () => void
  menu?: Menu
  /**
   * Com "Todas" no topo esta estante teria o menu de mídia. A capa é medida como
   * se ele estivesse lá, para não mudar de tamanho quando ele sai.
   */
  menuColumn?: boolean
  /** O que dizer quando não há nada. */
  emptyMessage?: string
  renderCard?: (title: T) => ReactNode
  /** À direita do nome da estante. */
  action?: ReactNode
}

const card = (title: Shelved) => (isSong(title) ? <ShelfSongCard song={title} /> : <Card title={title} />)

export function Shelf<T extends Shelved>({
  label,
  icon,
  titles,
  failed,
  onRetry,
  menu,
  menuColumn,
  emptyMessage,
  renderCard = card,
  action,
}: Props<T>) {
  const { t } = useTranslation()
  const slow = useDelayed(!titles && !failed)
  // Cada mídia do menu começa na primeira página.
  const [position, setPosition] = useState({ media: menu?.value, first: 0 })
  const first = position.media === menu?.value ? position.first : 0

  const coverOf = ({ sized }: SectionSize) => layoutShelf(sized, 0, 0).coverWidth
  const slotOf = (size: SectionSize) => (size.phone ? PHONE_COVER : coverOf(size))

  const content = (size: SectionSize, height: number | undefined) => {
    const { phone, width, measured } = size
    if (!titles && failed) {
      return (
        <Notice role="alert" message={t('shelf.error')}>
          <button type="button" onClick={onRetry} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
            {t('common.retry')}
          </button>
        </Notice>
      )
    }
    if (titles && titles.length === 0) return <Notice message={emptyMessage ?? t('shelf.empty')} />
    if (!measured || (!titles && !slow)) return null

    const slot = slotOf(size)
    if (!titles) {
      const count = Math.max(1, Math.floor(width / slot))
      return (
        <div role="status" style={rowStyle(height!)}>
          <span className="sr-only">{t('common.loading')}</span>
          <div className="mx-2 flex h-full items-end overflow-hidden">
            {Array.from({ length: count }, (_, index) => (
              <div key={index} className="flex-none pt-2" style={{ width: slot }}>
                <CardPlaceholder />
              </div>
            ))}
          </div>
        </div>
      )
    }
    if (phone) {
      return (
        <div style={rowStyle(height!)}>
          {/* Só o miolo rola: as capas somem atrás das laterais, que ficam paradas. */}
          <div className="mx-2 flex h-full snap-x items-end overflow-x-auto">
            {titles.map((title) => (
              <div key={keyOf(title)} data-slot="cover" className="flex-none snap-start pt-2" style={{ width: slot }}>
                {renderCard(title)}
              </div>
            ))}
          </div>
        </div>
      )
    }
    return (
      <ShelfRow
        titles={titles}
        width={width}
        coverWidth={coverOf(size)}
        first={first}
        onPage={(next) => setPosition({ media: menu?.value, first: next })}
        renderCard={renderCard}
      />
    )
  }

  return (
    <SectionFrame
      label={label}
      icon={icon}
      action={action}
      menu={menu}
      menuColumn={menuColumn}
      busy={!titles && !failed}
      height={(size) => rowHeight(slotOf(size))}
    >
      {content}
    </SectionFrame>
  )
}
