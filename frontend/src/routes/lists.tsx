// A tela "Listas": as metas na frente, depois as favoritas e as outras.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Flag, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLists, type ListCard } from '../app/lists'
import { useMedia } from '../app/media'
import { fold } from '../app/text'
import { useDelayed } from '../app/useDelayed'
import { GoalCard, PlainCard } from '../components/lists/cards'
import { ListForm, type Seed } from '../components/lists/ListForm'
import { ofMedia } from '../components/lists/media'
import { Notice } from '../components/states'
import { Chip } from '../components/ui/chip'
import { LIST_FILTERS, parseListsSearch, type ListFilter } from './lists-search'

type Sort = 'recent' | 'name' | 'size'

const BUTTON = 'flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold max-sm:flex-1'

const closedGoal = (list: ListCard) => !!list.goal && list.closed

const IN: Record<ListFilter, (list: ListCard) => boolean> = {
  // As encerradas só aparecem no filtro delas.
  all: (list) => !closedGoal(list),
  goals: (list) => !!list.goal && !list.closed,
  auto: (list) => list.automatic,
  shared: (list) => list.collaborators.length > 0,
  closed: closedGoal,
}

export function ListsPage() {
  const { t } = useTranslation()
  const lists = useLists()
  const { media } = useMedia()
  const navigate = useNavigate()
  const filter = parseListsSearch(useSearch({ strict: false })).filtro ?? 'all'
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [seed, setSeed] = useState<Seed | null>(null)
  const slow = useDelayed(!lists.data && !lists.isError)

  const data = lists.data
  const open = (id: number) => void navigate({ to: '/listas/$id', params: { id: String(id) } })

  if (!data) {
    return (
      <div className="px-3 py-4 md:px-7">
        {lists.isError ? (
          <Notice role="alert" message={t('lists.loadFailed')}>
            <button type="button" onClick={() => void lists.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
              {t('common.retry')}
            </button>
          </Notice>
        ) : (
          slow && (
            <div role="status" className="h-96 animate-pulse rounded-xl bg-panel">
              <span className="sr-only">{t('common.loading')}</span>
            </div>
          )
        )}
      </div>
    )
  }

  const all = data.results.filter((list) => ofMedia(list, media))
  const words = fold(q)
  const seen = all
    .filter((list) => IN[filter](list) && fold(`${list.name} ${list.description}`).includes(words))
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'size') return b.total - a.total
      // Sem título nenhum ela é a que acabou de nascer.
      return (b.last_added ?? '9').localeCompare(a.last_added ?? '9') || b.id - a.id
    })
  const goals = seen.filter((list) => list.goal).sort((a, b) => Number(b.favorite) - Number(a.favorite))
  const rest = seen.filter((list) => !list.goal)
  const favorites = rest.filter((list) => list.favorite)
  const groups = [
    { name: t('lists.favorites'), lists: favorites },
    { name: t(favorites.length ? 'lists.others' : 'lists.plain'), lists: rest.filter((list) => !list.favorite) },
  ].filter((group) => group.lists.length)

  return (
    <div className="flex flex-col gap-5 px-3 py-4 md:px-7">
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label={t('lists.filter')} className="flex min-w-0 flex-[1_1_20rem] flex-wrap gap-2">
          {LIST_FILTERS.map((one) => (
            <Chip
              key={one}
              on={one === filter}
              onClick={() => void navigate({ to: '/listas', search: parseListsSearch({ filtro: one }), replace: true })}
            >
              {t(`lists.chips.${one}`)}
              {one !== 'all' && ` ${all.filter(IN[one]).length}`}
            </Chip>
          ))}
        </div>
        <button type="button" onClick={() => setSeed({ isGoal: true })} className={`${BUTTON} bg-control hover:bg-selected`}>
          <Flag size={16} aria-hidden="true" />
          {t('lists.newGoal')}
        </button>
        <button type="button" onClick={() => setSeed({})} className={`${BUTTON} bg-ink text-sidebar`}>
          <Plus size={16} aria-hidden="true" />
          {t('lists.newList')}
        </button>
      </div>

      {data.results.length === 0 ? (
        <Notice message={t('lists.noneYet')} />
      ) : (
        <div className="flex flex-wrap gap-2.5">
          <input
            type="search"
            aria-label={t('lists.search')}
            placeholder={t('lists.search')}
            value={q}
            onChange={(event) => setQ(event.target.value)}
            className="h-11 min-w-0 flex-[1_1_10rem] rounded-lg bg-control px-3 placeholder:text-quiet md:max-w-64"
          />
          <select
            aria-label={t('lists.sort')}
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
            className="h-11 flex-none rounded-lg bg-control px-3"
          >
            {(['recent', 'name', 'size'] as const).map((one) => (
              <option key={one} value={one}>
                {t(`lists.sorts.${one}`)}
              </option>
            ))}
          </select>
        </div>
      )}

      {goals.length > 0 && (
        <section aria-label={t('lists.goals')}>
          <h2 className="mb-3 text-xl font-bold">{t('lists.goals')}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-x-6 gap-y-7">
            {goals.map((list) => (
              <GoalCard key={list.id} list={list} today={data.today} />
            ))}
          </div>
        </section>
      )}
      {groups.map((group) => (
        <section key={group.name} aria-label={group.name}>
          <h2 className="mb-3 text-xl font-bold">{group.name}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-x-6 gap-y-7">
            {group.lists.map((list) => (
              <PlainCard key={list.id} list={list} />
            ))}
          </div>
        </section>
      ))}
      {data.results.length > 0 && !seen.length && <p className="py-12 text-center text-quiet">{t('lists.none')}</p>}

      {seed && <ListForm seed={seed} today={data.today} onClose={() => setSeed(null)} onSaved={open} />}
    </div>
  )
}
