// A prateleira pequena dos cartões: o fundo, as capas e a tábua.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { ListTitle } from '../../app/lists'
import { Poster } from '../Poster'
import { itemName } from './text'

type Props = {
  label?: string
  titles: ListTitle[]
  total: number
  /** Quantas capas cabem; o resto vira "+N". */
  most: number
  cover: string
  className: string
}

export function CoverRow({ label, titles, total, most, cover, className }: Props) {
  const { t } = useTranslation()
  const shown = titles.slice(0, most)
  return (
    <div role="group" aria-label={label} className={`flex items-end gap-2 overflow-hidden bg-shelf-back px-3.5 pt-3 ${className}`}>
      {shown.map((title) => (
        <div key={title.id} className="min-w-0" style={{ flex: `0 1 ${cover}` }}>
          <Poster title={{ ...title, title: itemName(title, t) }} bare />
        </div>
      ))}
      {total > shown.length && <span className="self-center text-sm font-semibold text-quiet">+{total - shown.length}</span>}
      {!total && <span className="self-center text-sm text-quiet">{t('lists.noTitles')}</span>}
    </div>
  )
}

/** A frente da tábua; o que vai nela fica na altura da etiqueta. */
export function Wood({ children, className = 'h-3.5' }: { children?: ReactNode; className?: string }) {
  return <div className={`border-t-2 border-shelf-edge bg-shelf-front px-3.5 pt-[5px] ${className}`}>{children}</div>
}

/** A barra de uma meta, com o traço de onde o ritmo exato estaria hoje. */
export function GoalBar({ ratio, gone, color, label }: { ratio: number; gone: number | null; color: string; label: string }) {
  return (
    <div role="img" aria-label={label} className="relative h-1 rounded-full bg-black/60">
      <div className="h-full rounded-full" style={{ width: `${ratio * 100}%`, background: color }} />
      {gone !== null && (
        <span data-testid="today" className="absolute -top-1 h-3 w-0.5 bg-ink" style={{ left: `${gone * 100}%` }} />
      )}
    </div>
  )
}
