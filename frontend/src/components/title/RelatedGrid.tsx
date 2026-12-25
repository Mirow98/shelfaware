// Títulos ligados a este: sequência, expansões e parecidos.
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAdd } from '../../app/catalogue'
import { formatDay, formatRelease, isFuture } from '../../app/format'
import { formatMinutes } from '../../app/record'
import type { TitleCard } from '../../app/titleData'
import type { Status } from '../../routes/library-search'
import { Board } from '../Card'
import { CoverLink } from '../CoverLink'
import { mediaColor } from '../media'
import { Poster } from '../Poster'
import { StatusIcon } from './StatusIcon'

export type Related = TitleCard & { kind?: string }

export function RelatedGrid({ items }: { items: Related[] }) {
  return (
    <ol className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-y-6 md:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]">
      {items.map((item) => (
        <li key={`${item.media_type}:${item.media_id}`} className="min-w-0">
          <RelatedCard item={item} />
        </li>
      ))}
    </ol>
  )
}

type CardProps = {
  item: Related
  /** O lugar numa sequência. */
  number?: number
  /** O título desta página, destacado na sequência. */
  current?: boolean
  /** Numa prateleira, que tem uma tábua só; com capas de dois tamanhos, a altura da maior. */
  coverHeight?: string
}

export function RelatedCard({ item, number, current, coverHeight }: CardProps) {
  const { t } = useTranslation()
  const add = useAdd()

  return (
    <article aria-current={current || undefined} className="flex h-full flex-col">
      <div className={`flex items-end ${coverHeight ?? ''}`}>
        <div className={`mx-[9px] min-w-0 flex-1 rounded-t ${current ? 'outline-3 outline-offset-3 outline-ink' : ''}`}>
          <CoverLink item={item} className="block rounded-t">
            <Poster title={item} large={current} />
          </CoverLink>
        </div>
      </div>
      {coverHeight !== undefined ? <div aria-hidden="true" className="h-[7px] bg-board" /> : <Board color={mediaColor(item.media_type)} />}
      <div className="flex flex-1 flex-col gap-1.5 px-[9px] pt-2.5">
        {current && (
          <p className="self-start rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-sidebar">{t('title.franchise.here')}</p>
        )}
        <p className="flex items-baseline gap-2">
          {number !== undefined && (
            <span className="text-2xl leading-6 font-extrabold text-quiet [font-stretch:70%]">{number}</span>
          )}
          <span className="line-clamp-2 min-w-0 text-sm font-semibold" title={item.title}>
            {item.title}
          </span>
        </p>
        {item.kind && <p className="text-[13px] text-quiet">{t(`title.kind.${item.kind as 'dlc'}`)}</p>}
        <CardStatus item={item} />
        {!item.status && (
          <button
            type="button"
            aria-label={`${t('status.Planning', { context: item.media_type })}: ${item.title}`}
            aria-disabled={add.isPending}
            onClick={() => !add.isPending && add.mutate({ result: item, status: 'Planning' })}
            className="flex h-11 items-center justify-center gap-2 self-start rounded-lg bg-control px-3 text-sm font-semibold hover:bg-selected"
          >
            <Plus size={16} aria-hidden="true" />
            {add.isPending ? t('card.saving') : t('status.Planning', { context: item.media_type })}
          </button>
        )}
      </div>
    </article>
  )
}

/** O que a pessoa já fez com o título relacionado, em uma linha. */
function CardStatus({ item }: { item: Related }) {
  const { t, i18n } = useTranslation()
  const status = item.status as Status | null
  const released = item.release_date && isFuture(item.release_date) ? formatRelease(item.release_date, i18n.language) : null
  if (!status && !released) return null

  const parts = [
    status && t(`status.${status}`, { context: item.media_type }),
    item.media_type === 'game' && item.progress ? formatMinutes(item.progress, t) : null,
    status === 'Completed' && item.finished_at ? formatDay(item.finished_at, i18n.language) : null,
    released && t('title.outOn', { date: released }),
  ]
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-soft">
      {status && <StatusIcon status={status} size={14} />}
      <span>{parts.filter(Boolean).join(', ')}</span>
    </p>
  )
}
