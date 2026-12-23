// Títulos ligados a este: sequência, expansões e parecidos.
import { Bookmark, Check, CircleSlash, Pause, Play, Plus, type LucideIcon } from 'lucide-react'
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

const ICONS: Record<Status, LucideIcon> = {
  'In progress': Play,
  Planning: Bookmark,
  Completed: Check,
  Paused: Pause,
  Dropped: CircleSlash,
}

export type Related = TitleCard & { kind?: string }

type Props = {
  items: Related[]
  /** Numerados na ordem, numa sequência. */
  numbered?: boolean
  /** O título desta página, destacado na sequência. */
  current?: string
}

export function RelatedGrid({ items, numbered, current }: Props) {
  return (
    <ol className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-y-6 md:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]">
      {items.map((item, index) => (
        <li key={`${item.media_type}:${item.media_id}`} className="min-w-0">
          <RelatedCard item={item} number={numbered ? index + 1 : undefined} current={item.media_id === current} />
        </li>
      ))}
    </ol>
  )
}

function RelatedCard({ item, number, current }: { item: Related; number?: number; current: boolean }) {
  const { t } = useTranslation()
  const add = useAdd()

  return (
    <article aria-current={current || undefined} className="flex h-full flex-col">
      <div className={`mx-[9px] rounded-t ${current ? 'outline-2 outline-offset-4 outline-ink' : ''}`}>
        <CoverLink item={item} className="block rounded-t">
          <Poster title={item} />
        </CoverLink>
      </div>
      <Board color={mediaColor(item.media_type)} />
      <div className="flex flex-1 flex-col gap-1.5 px-[9px] pt-2.5">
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
            aria-label={t('title.queueOf', { title: item.title })}
            aria-disabled={add.isPending}
            onClick={() => !add.isPending && add.mutate({ result: item, status: 'Planning' })}
            className="flex h-11 items-center justify-center gap-2 self-start rounded-lg bg-control px-3 text-sm font-semibold hover:bg-selected"
          >
            <Plus size={16} aria-hidden="true" />
            {t(add.isPending ? 'card.saving' : 'title.queue')}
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
    status && t(`status.${status}`),
    item.media_type === 'game' && item.progress ? formatMinutes(item.progress, t) : null,
    status === 'Completed' && item.finished_at ? formatDay(item.finished_at, i18n.language) : null,
    released && t('title.outOn', { date: released }),
  ]
  const Icon = status && ICONS[status]
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-soft">
      {Icon && <Icon size={14} aria-hidden="true" className="flex-none" />}
      <span>{parts.filter(Boolean).join(', ')}</span>
    </p>
  )
}
