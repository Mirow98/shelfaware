// Os cartões da tela "Listas": o de uma meta e o de uma lista comum.
import { Link } from '@tanstack/react-router'
import { Heart, ListFilter, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useListWrites, type ListCard } from '../../app/lists'
import { listColor } from './media'
import { paceOf } from './pace'
import { CoverRow, GoalBar, Wood } from './shelf'
import { StateTag } from './StateTag'
import { periodText, rateText } from './text'

export function FavoriteButton({ list }: { list: Pick<ListCard, 'id' | 'name' | 'favorite'> }) {
  const { t } = useTranslation()
  const { favorite } = useListWrites()
  const label = t(list.favorite ? 'lists.unfavorite' : 'lists.favorite', { name: list.name })
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={list.favorite}
      onClick={() => void favorite(list.id, !list.favorite)}
      // relative: fica por cima do link que cobre o cartão.
      className="relative z-10 grid size-11 flex-none place-items-center rounded-lg hover:bg-control"
    >
      <Heart size={18} aria-hidden="true" fill={list.favorite ? 'currentColor' : 'none'} />
    </button>
  )
}

/** O nome, que leva à lista; o link cobre o cartão inteiro. */
function Name({ list, className }: { list: ListCard; className: string }) {
  return (
    <h3 className={className}>
      <Link to="/listas/$id" params={{ id: String(list.id) }} className="break-words after:absolute after:inset-0">
        {list.name}
      </Link>
    </h3>
  )
}

export function GoalCard({ list, today }: { list: ListCard; today: string }) {
  const { t, i18n } = useTranslation()
  const goal = list.goal!
  const pace = paceOf({ ...list, goal }, today)
  const label = t('lists.barLabel', { done: list.done, total: pace.counted })
  const side = list.closed
    ? pace.left
      ? t('lists.leftOut', { count: pace.left })
      : list.waiting
        ? t('lists.waiting', { count: list.waiting })
        : t('lists.allDone')
    : list.waiting
      ? [pace.need && rateText(pace.need, t), t('lists.waiting', { count: list.waiting })].filter(Boolean).join(', ')
      : pace.need
        ? rateText(pace.need, t)
        : ''

  return (
    <article className="relative flex min-w-0 flex-col">
      <div className="flex items-start gap-2 rounded-t-xl bg-panel py-3 pr-1.5 pl-4">
        <div className="min-w-0 flex-1">
          <Name list={list} className="text-[17px] leading-snug font-bold" />
          <p className="text-sm text-quiet">{periodText(goal, list.closed, pace, today, i18n.language, t)}</p>
        </div>
        <span className="mt-0.5">
          <StateTag pace={pace} />
        </span>
        <FavoriteButton list={list} />
      </div>
      <CoverRow
        label={t(list.closed ? 'lists.all' : 'lists.next')}
        titles={list.front}
        total={list.front_total}
        most={5}
        cover="76px"
        className="h-36"
      />
      <Wood>
        <GoalBar ratio={pace.ratio} gone={pace.gone} color={listColor(list.media_types)} label={label} />
      </Wood>
      <div className="flex flex-wrap justify-between gap-x-3 rounded-b-xl bg-panel px-4 pt-2.5 pb-3 text-[15px]">
        <strong>{t('lists.done', { done: list.done, total: pace.counted })}</strong>
        <span className="text-soft">{side}</span>
      </div>
    </article>
  )
}

export function PlainCard({ list }: { list: ListCard }) {
  const { t } = useTranslation()
  const mark = list.automatic ? [ListFilter, 'lists.autoMark'] as const : list.collaborators.length ? [Users, 'lists.sharedMark'] as const : null
  const Mark = mark?.[0]
  const line = [t('lists.titles', { count: list.total }), list.done ? t('lists.completed', { count: list.done }) : null]
    .filter(Boolean)
    .join(', ')

  return (
    <article className="relative min-w-0">
      <CoverRow titles={list.front} total={list.front_total} most={4} cover="62px" className="h-29 rounded-t-md" />
      <Wood />
      <div className="flex items-start gap-1 pt-2">
        <div className="min-w-0 flex-1 pt-0.5">
          <Name list={list} className="text-base leading-snug font-bold" />
          <p className="flex items-center gap-1.5 text-sm text-quiet">
            {Mark && (
              <>
                <Mark size={14} aria-hidden="true" className="flex-none" />
                <span className="sr-only">{t(mark[1])}</span>
              </>
            )}
            <span>{line}</span>
          </p>
        </div>
        <FavoriteButton list={list} />
      </div>
    </article>
  )
}
