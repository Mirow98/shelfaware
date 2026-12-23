import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { mediaColor } from '../media'
import { axisStep, longTime, typesOf, type Column } from './numbers'

const HEIGHT = 200

/** Horas por mês ou por ano, empilhadas por mídia, com a mesma coisa em tabela. */
export function HoursChart({ title, columns }: { title: string; columns: Column[] }) {
  const { t } = useTranslation()
  const [table, setTable] = useState(false)
  const types = typesOf(columns)

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-[15px] font-bold">{title}</h3>
        {types.length > 1 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-soft">
            {types.map((type) => (
              <li key={type} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: mediaColor(type) }} />
                {t(`media.${type}`)}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => setTable(!table)}
          className="h-8 rounded-full bg-control px-3 text-[13px] font-semibold hover:bg-selected"
        >
          {t(table ? 'dashboard.asChart' : 'dashboard.asTable')}
        </button>
      </div>
      {table ? <Table columns={columns} types={types} /> : <Bars title={title} columns={columns} types={types} />}
    </div>
  )
}

function Bars({ title, columns, types }: { title: string; columns: Column[]; types: string[] }) {
  const { t, i18n } = useTranslation()
  const [at, setAt] = useState<number | null>(null)
  // Uma coluna só no caminho do Tab; as setas andam entre elas.
  const [stop, setStop] = useState(0)
  const step = axisStep(Math.max(0, ...columns.map((column) => column.total)))
  const top = step * 3 * 60

  const read = (column: Column) => {
    const parts = column.parts.map((part) => `${t(`media.${part.media_type}`)} ${longTime(part.minutes, i18n.language, t)}`)
    const total = `${column.name}: ${longTime(column.total, i18n.language, t)}`
    return types.length > 1 && parts.length ? `${total} — ${parts.join(', ')}` : total
  }

  const keys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: columns.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const bars = event.currentTarget.parentElement!.children
    ;(bars[Math.max(0, Math.min(to, columns.length - 1))] as HTMLElement).focus()
  }

  return (
    <>
      <div className="relative mt-4 ml-11" style={{ height: HEIGHT }}>
        {[3, 2, 1, 0].map((line) => (
          <div key={line} aria-hidden="true" className="absolute inset-x-0 border-t border-board" style={{ top: `${100 - (line / 3) * 100}%` }}>
            <span className="absolute -top-2.5 right-full pr-2 text-xs whitespace-nowrap text-quiet tabular-nums">
              {step * line} h
            </span>
          </div>
        ))}
        <div role="group" aria-label={title} className="absolute inset-0 flex">
          {columns.map((column, index) => (
            <button
              key={column.key}
              type="button"
              aria-label={read(column)}
              tabIndex={index === Math.min(stop, columns.length - 1) ? 0 : -1}
              onPointerEnter={() => setAt(index)}
              onPointerLeave={(event) => event.pointerType === 'mouse' && setAt(null)}
              onClick={() => setAt(index)}
              onFocus={() => {
                setAt(index)
                setStop(index)
              }}
              onBlur={() => setAt(null)}
              onKeyDown={(event) => keys(event, index)}
              className={`flex h-full min-w-0 flex-1 flex-col-reverse items-center rounded ${at === index ? 'bg-control' : ''}`}
            >
              {column.parts.map((part, order) => (
                <span
                  key={part.media_type}
                  data-media={part.media_type}
                  className={`box-border w-6 max-w-[80%] flex-none border-t-2 border-transparent bg-clip-padding ${order === column.parts.length - 1 ? 'rounded-t' : ''}`}
                  style={{ height: `max(4px, ${(part.minutes / top) * 100}%)`, backgroundColor: mediaColor(part.media_type) }}
                />
              ))}
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mt-1.5 ml-11 flex text-xs text-quiet">
        {columns.map((column) => (
          <span key={column.key} className="min-w-0 flex-1 overflow-hidden text-center whitespace-nowrap">
            <span className="max-sm:hidden">{column.label}</span>
            <span className="sm:hidden">{column.short}</span>
          </span>
        ))}
      </div>
      {/* Duas linhas reservadas: a coluna lida não empurra o que vem depois. */}
      <p aria-live="polite" className="mt-2.5 min-h-10 text-[13px] leading-5 text-soft">
        {at === null || !columns[at] ? t('dashboard.pointColumn') : read(columns[at])}
      </p>
    </>
  )
}

function Table({ columns, types }: { columns: Column[]; types: string[] }) {
  const { t, i18n } = useTranslation()
  const cell = 'border-b border-board px-1 py-1.5 whitespace-nowrap'
  const number = `${cell} text-right`
  const time = (minutes: number) => (minutes ? longTime(minutes, i18n.language, t) : '–')

  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-[13px] tabular-nums">
        <thead>
          <tr className="text-quiet">
            <th scope="col" className={`${cell} text-left`}>
              {t('dashboard.periodColumn')}
            </th>
            {types.map((type) => (
              <th key={type} scope="col" className={number}>
                {t(`media.${type}`)}
              </th>
            ))}
            {types.length > 1 && (
              <th scope="col" className={number}>
                {t('dashboard.total')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.key}>
              <th scope="row" className={`${cell} text-left font-semibold`}>
                {column.name}
              </th>
              {types.map((type) => (
                <td key={type} className={number}>
                  {time(column.parts.find((part) => part.media_type === type)?.minutes ?? 0)}
                </td>
              ))}
              {types.length > 1 && <td className={`${number} font-bold`}>{time(column.total)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
