import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useDelayed } from '../../app/useDelayed'
import { useElementWidth } from '../../app/useElementWidth'
import { useMediaQuery } from '../../app/useMediaQuery'
import { yamtrackUrl } from '../../app/yamtrack'
import { Card } from '../Card'
import { CardPlaceholder, Notice } from '../states'
import type { Title } from '../title'
import { layoutShelf } from './layout'
import { MediaMenu, type Menu } from './MediaMenu'
import { ShelfRow } from './ShelfRow'
import { rowHeight, rowStyle } from './size'

const PHONE = '(max-width: 767px)'
const PHONE_COVER = 150

type Props = {
  label: string
  icon?: ReactNode
  /** Indefinido enquanto carrega. A estante não sabe de onde os títulos vêm. */
  titles: Title[] | undefined
  failed?: boolean
  onRetry?: () => void
  menu?: Menu
}

export function Shelf({ label, icon, titles, failed, onRetry, menu }: Props) {
  const { t } = useTranslation()
  const headingId = useId()
  const phone = useMediaQuery(PHONE)
  const [ref, width] = useElementWidth()
  const slow = useDelayed(!titles && !failed)
  // Cada mídia do menu começa na primeira página.
  const [position, setPosition] = useState({ media: menu?.value, first: 0 })
  const first = position.media === menu?.value ? position.first : 0

  const { coverWidth } = layoutShelf(width, 0, 0)
  const slot = phone ? PHONE_COVER : coverWidth
  const height = width === 0 ? undefined : rowHeight(slot)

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
    content = (
      <Notice message={t('shelf.empty')}>
        <a href={yamtrackUrl('/create')} className="flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar">
          {t('shelf.add')}
        </a>
      </Notice>
    )
  } else if (width > 0 && (titles || slow)) {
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
              <Card title={title} />
            </div>
          ))}
        </div>
      )
    } else {
      content = (
        <ShelfRow
          titles={titles}
          width={width}
          first={first}
          onPage={(next) => setPosition({ media: menu?.value, first: next })}
        />
      )
    }
  }

  return (
    <section aria-labelledby={headingId} aria-busy={!titles && !failed} className="px-3 py-4 md:px-7">
      <h2 id={headingId} className="mb-3 flex items-center gap-2.5 text-xl leading-7 font-bold">
        {icon}
        {label}
      </h2>
      <div className={phone ? 'flex flex-col gap-2' : 'flex items-start gap-3'}>
        {menu && <MediaMenu menu={menu} inline={phone} />}
        <div ref={ref} className="min-w-0 flex-1" style={{ minHeight: height }}>
          {content}
        </div>
      </div>
    </section>
  )
}
