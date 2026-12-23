import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useDelayed } from '../../app/useDelayed'
import { useElementWidth } from '../../app/useElementWidth'
import { useMediaQuery } from '../../app/useMediaQuery'
import { Card } from '../Card'
import { CardPlaceholder, Notice } from '../states'
import type { Title } from '../title'
import { layoutShelf, MENU_COLUMN } from './layout'
import { MediaMenu, type Menu } from './MediaMenu'
import { ShelfRow } from './ShelfRow'
import { rowHeight, rowStyle } from './size'

const PHONE = '(max-width: 767px)'
const PHONE_COVER = 150

type Props<T extends Title> = {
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

const card = (title: Title) => <Card title={title} />

export function Shelf<T extends Title>({
  label,
  icon,
  titles,
  failed,
  onRetry,
  menu,
  menuColumn = !!menu,
  emptyMessage,
  renderCard = card,
  action,
}: Props<T>) {
  const { t } = useTranslation()
  const headingId = useId()
  const phone = useMediaQuery(PHONE)
  const [ref, rowWidth] = useElementWidth()
  const slow = useDelayed(!titles && !failed)
  // Cada mídia do menu começa na primeira página.
  const [position, setPosition] = useState({ media: menu?.value, first: 0 })
  const first = position.media === menu?.value ? position.first : 0

  const beside = (there: boolean) => Math.max(0, rowWidth - (there && !phone ? MENU_COLUMN : 0))
  const width = beside(!!menu)
  const { coverWidth } = layoutShelf(beside(menuColumn), 0, 0)
  const slot = phone ? PHONE_COVER : coverWidth
  const height = rowWidth === 0 ? undefined : rowHeight(slot)

  let content: ReactNode = null
  if (!titles && failed) {
    content = (
      <Notice role="alert" message={t('shelf.error')}>
        <button type="button" onClick={onRetry} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
          {t('common.retry')}
        </button>
      </Notice>
    )
  } else if (titles && titles.length === 0) {
    content = <Notice message={emptyMessage ?? t('shelf.empty')} />
  } else if (rowWidth > 0 && (titles || slow)) {
    if (!titles) {
      const count = Math.max(1, Math.floor(width / slot))
      content = (
        <div role="status" className="flex items-end overflow-hidden" style={rowStyle(height!)}>
          <span className="sr-only">{t('common.loading')}</span>
          {Array.from({ length: count }, (_, index) => (
            <div key={index} className="flex-none pt-2" style={{ width: slot }}>
              <CardPlaceholder />
            </div>
          ))}
        </div>
      )
    } else if (phone) {
      content = (
        <div className="flex snap-x items-end overflow-x-auto" style={rowStyle(height!)}>
          {titles.map((title) => (
            <div key={title.id} data-slot="cover" className="flex-none snap-start pt-2" style={{ width: slot }}>
              {renderCard(title)}
            </div>
          ))}
        </div>
      )
    } else {
      content = (
        <ShelfRow
          titles={titles}
          width={width}
          coverWidth={coverWidth}
          first={first}
          onPage={(next) => setPosition({ media: menu?.value, first: next })}
          renderCard={renderCard}
        />
      )
    }
  }

  return (
    <section aria-labelledby={headingId} aria-busy={!titles && !failed} className="px-3 py-4 md:px-7">
      <div className="mb-3 flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={headingId} className="mr-auto flex items-center gap-2.5 text-xl leading-7 font-bold">
          {icon}
          {label}
        </h2>
        {action}
      </div>
      <div ref={ref} className={phone ? 'flex flex-col gap-2' : 'flex items-start gap-3'}>
        {menu && <MediaMenu menu={menu} inline={phone} height={height} />}
        {/* No celular o menu é uma linha: o lugar dele fica, para nada subir. */}
        {phone && menuColumn && !menu && <div aria-hidden="true" className="h-13" />}
        <div className="min-w-0 flex-1" style={{ minHeight: height }}>
          {content}
        </div>
      </div>
    </section>
  )
}
