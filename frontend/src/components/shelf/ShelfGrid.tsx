import { useElementWidth } from '../../app/useElementWidth'
import type { Key, ReactNode } from 'react'
import { CardPlaceholder } from '../states'
import { layoutGrid, SIDE } from './layout'
import { rowHeight, rowStyle } from './size'

type Props<T> = {
  items: T[] | undefined
  keyOf: (item: T) => Key
  children: (item: T) => ReactNode
}

/** Fileiras do móvel cheias de capas. Sem `items`, mostra o esqueleto. */
export function ShelfGrid<T>({ items, keyOf, children }: Props<T>) {
  const [ref, width] = useElementWidth()
  const { columns, coverWidth } = layoutGrid(width)

  const rows: (T | undefined)[][] = []
  const all: (T | undefined)[] = items ?? Array.from({ length: columns * 2 }, () => undefined)
  for (let at = 0; at < all.length; at += columns) rows.push(all.slice(at, at + columns))

  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-4">
      {width > 0 &&
        rows.map((row, index) => (
          <div
            key={row[0] ? keyOf(row[0]) : index}
            data-slot="row"
            className="flex items-end"
            style={{ ...rowStyle(rowHeight(coverWidth)), paddingInline: SIDE }}
          >
            {row.map((item, column) => (
              <div key={item ? keyOf(item) : column} data-slot="cover" className="flex-none pt-2" style={{ width: coverWidth }}>
                {item ? children(item) : <CardPlaceholder />}
              </div>
            ))}
          </div>
        ))}
    </div>
  )
}
