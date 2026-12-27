import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Shelved } from '../music/song'
import { keyOf } from '../title'
import { Book } from './Book'
import { layoutShelf } from './layout'
import { coverHeight, FOOT, rowHeight, rowStyle } from './size'
import { usePageGesture } from './usePageGesture'
import { useRest } from './useRest'

// Alturas variadas, como livros de verdade numa estante.
const BOOK_HEIGHTS = [1, 0.94, 1.04, 0.97, 0.91, 1.02]

type Props<T extends Shelved> = {
  titles: T[]
  width: number
  coverWidth: number
  first: number
  onPage: (first: number) => void
  renderCard: (title: T) => ReactNode
}

/** A fileira de telas largas: capas, a vitrine e os livros. */
export function ShelfRow<T extends Shelved>({ titles, width, coverWidth, first, onPage, renderCard }: Props<T>) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<number | null>(null)
  const rest = useRest(setChosen)

  const layout = layoutShelf(width, titles.length, first, coverWidth)
  const { start, perPage, page, pages } = layout
  const covers = titles.slice(start, start + layout.covers)
  const books = titles.slice(start + perPage, start + perPage + layout.books)
  const shown = books.find((book) => book.id === chosen) ?? books[0]
  const poster = coverHeight(coverWidth)

  const turn = (by: number) => {
    const next = page + by
    if (next < 0 || next >= pages) return
    rest.cancel()
    setChosen(null)
    onPage(next * perPage)
  }
  const row = usePageGesture(turn)

  return (
    <div ref={row} className="flex items-end" style={rowStyle(rowHeight(coverWidth))}>
      {layout.paged && (
        <div className="flex flex-none flex-col">
          <Arrow side="ml-2 mr-0.5" label={t('shelf.previous')} icon={ChevronLeft} off={page === 0} onClick={() => turn(-1)} />
          <div style={{ height: FOOT + 6 }} />
        </div>
      )}
      {covers.map((title) => (
        <div key={keyOf(title)} data-slot="cover" className="flex-none pt-2" style={{ width: coverWidth }}>
          {renderCard(title)}
        </div>
      ))}
      {shown && (
        <div data-slot="display" className="relative flex-none pt-2" style={{ width: coverWidth }}>
          <div aria-hidden="true" className="absolute inset-x-0 top-0 rounded-t-md bg-ink/10" style={{ bottom: FOOT }} />
          <Fragment key={keyOf(shown)}>{renderCard(shown)}</Fragment>
        </div>
      )}
      {books.map((book, index) => (
        <div key={keyOf(book)} data-slot="book" className="w-[52px] flex-none">
          <Book
            title={book}
            height={Math.round(poster * BOOK_HEIGHTS[index % BOOK_HEIGHTS.length])}
            selected={book.id === shown?.id}
            onOpen={() => {
              rest.cancel()
              setChosen(book.id)
            }}
            onMove={(event) => rest.move(book.id, event)}
            onLeave={rest.cancel}
          />
          <div style={{ height: FOOT }} />
        </div>
      ))}
      {layout.paged && (
        <div className="ml-auto flex flex-none flex-col">
          <Arrow side="mr-2 ml-0.5" label={t('shelf.next')} icon={ChevronRight} off={page === pages - 1} onClick={() => turn(1)} />
          <p
            aria-live="polite"
            className="pt-4 text-center text-xs leading-5 font-semibold text-quiet"
            style={{ height: FOOT + 6 }}
          >
            {t('shelf.page', { page: page + 1, pages })}
          </p>
        </div>
      )}
    </div>
  )
}

type ArrowProps = { side: string; label: string; icon: typeof ChevronLeft; off: boolean; onClick: () => void }

function Arrow({ side, label, icon: Icon, off, onClick }: ArrowProps) {
  // aria-disabled em vez de disabled: na última página o foco não se perde.
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-disabled={off}
      onClick={onClick}
      className={`grid h-36 w-[26px] flex-none place-items-center rounded-lg bg-panel aria-disabled:cursor-default aria-disabled:opacity-40 ${side}`}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  )
}
