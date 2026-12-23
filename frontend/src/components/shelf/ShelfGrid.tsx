import { useElementWidth } from '../../app/useElementWidth'
import { Card } from '../Card'
import { CardPlaceholder } from '../states'
import type { Title } from '../title'
import { layoutGrid, SIDE } from './layout'
import { rowHeight, rowStyle } from './size'

/** Fileiras do móvel cheias de capas. Sem `titles`, mostra o esqueleto. */
export function ShelfGrid({ titles }: { titles: Title[] | undefined }) {
  const [ref, width] = useElementWidth()
  const { columns, coverWidth } = layoutGrid(width)

  const rows: (Title | undefined)[][] = []
  const items = titles ?? Array.from({ length: columns * 2 }, () => undefined)
  for (let at = 0; at < items.length; at += columns) rows.push(items.slice(at, at + columns))

  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-4">
      {width > 0 &&
        rows.map((row, index) => (
          <div
            key={row[0]?.id ?? index}
            data-slot="row"
            className="flex items-end"
            style={{ ...rowStyle(rowHeight(coverWidth)), paddingInline: SIDE }}
          >
            {row.map((title, column) => (
              <div key={title?.id ?? column} data-slot="cover" className="flex-none pt-2" style={{ width: coverWidth }}>
                {title ? <Card title={title} /> : <CardPlaceholder />}
              </div>
            ))}
          </div>
        ))}
    </div>
  )
}
