import { ArrowDownUp, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLibraryPages, useTags } from '../app/library'
import { useDelayed } from '../app/useDelayed'
import { yamtrackUrl } from '../app/yamtrack'
import { activeFilters, SORTS, type LibrarySearch } from '../routes/library-search'
import { Card } from './Card'
import { isSong, mergedPages } from './music/song'
import { ShelfSongCard } from './music/SongCard'
import { TidyQueue } from './TidyQueue'
import { keyOf } from './title'
import { FilterPanel } from './FilterPanel'
import { ShelfGrid } from './shelf/ShelfGrid'
import { Notice } from './states'
import { MenuContent, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from './ui/menu'

const BUTTON = 'flex h-11 flex-none items-center gap-2 rounded-lg px-4 text-sm font-semibold'

type Props = {
  media: string
  search: LibrarySearch
  update: (change: Partial<LibrarySearch>) => void
  /** Limpa também o texto do campo de busca. */
  onClear: () => void
  /** O campo de busca, que divide a linha com o botão de filtros. */
  field: ReactNode
}

/** A biblioteca: filtros, ordenação e as estantes. */
export function LibraryShelves({ media, search, update, onClear, field }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const panel = useId()
  const tags = useTags()
  const pages = useLibraryPages(media, search)
  const first = pages.data?.pages[0]
  const titles = pages.data && mergedPages(pages.data.pages)
  const active = activeFilters(search)
  const narrowed = active > 0 || !!search.q
  const slow = useDelayed(!pages.data && !pages.isError)

  return (
    <>
      <div className="flex gap-2">
        {field}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
          className={`${BUTTON} bg-control`}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          <span className="max-sm:sr-only">{t('library.filters')}</span>
          {active > 0 && (
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-xs text-sidebar">
              {active}
            </span>
          )}
        </button>
      </div>

      {open && (
        <FilterPanel
          id={panel}
          media={media}
          search={search}
          // Uma tag que veio no endereço aparece mesmo que já não exista, para poder desligar.
          tags={[...new Set([...(tags.data ?? []), ...(search.tags ?? [])])]}
          onChange={update}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="mr-auto font-bold">
          {first &&
            (narrowed
              ? t('library.countOf', { total: first.total, all: first.library_total })
              : t('library.count', { count: first.total }))}
        </p>
        {/* Só os jogos se arrumam assim: com outra mídia no topo não há o que oferecer. */}
        {(media === 'all' || media === 'game') && search.status?.join() === 'Planning' && (
          <TidyQueue className={`${BUTTON} bg-control hover:bg-selected`} />
        )}
        {narrowed && (
          <button type="button" onClick={onClear} className={`${BUTTON} text-soft hover:bg-control`}>
            <X size={16} aria-hidden="true" />
            {t('library.clear')}
          </button>
        )}
        <MenuRoot>
          <MenuTrigger className={`${BUTTON} ml-auto text-soft hover:bg-control`}>
            <ArrowDownUp size={16} aria-hidden="true" />
            {t(`library.sort.${search.sort ?? 'touched'}`)}
          </MenuTrigger>
          <MenuContent>
            <MenuRadioGroup
              value={search.sort ?? 'touched'}
              onValueChange={(sort) => update({ sort: sort as LibrarySearch['sort'] })}
            >
              {SORTS.map((sort) => (
                <MenuRadioItem key={sort} value={sort}>
                  {t(`library.sort.${sort}`)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </MenuRoot>
      </div>

      {pages.isError && !titles ? (
        <Notice role="alert" message={t('library.error')}>
          <button type="button" onClick={() => void pages.refetch()} className={`${BUTTON} bg-ink text-sidebar`}>
            {t('common.retry')}
          </button>
        </Notice>
      ) : first?.total === 0 ? (
        first.library_total === 0 ? (
          <Notice message={t('shelf.empty')}>
            <a href={yamtrackUrl('/create')} className={`${BUTTON} bg-ink text-sidebar`}>
              {t('shelf.add')}
            </a>
          </Notice>
        ) : (
          <Notice message={t('library.noMatch')}>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={onClear} className={`${BUTTON} bg-ink text-sidebar`}>
                {t('library.clear')}
              </button>
              {search.q && (
                <button type="button" onClick={() => update({ online: true })} className={`${BUTTON} bg-control`}>
                  {t('online.searchThere')}
                </button>
              )}
            </div>
          </Notice>
        )
      ) : (
        (titles || slow) && (
          <ShelfGrid items={titles} keyOf={keyOf}>
            {(title) => (isSong(title) ? <ShelfSongCard song={title} /> : <Card title={title} />)}
          </ShelfGrid>
        )
      )}

      {pages.hasNextPage && !pages.isPlaceholderData && (
        <MoreButton
          busy={pages.isFetchingNextPage}
          failed={pages.isFetchNextPageError}
          onMore={() => void pages.fetchNextPage()}
        />
      )}
    </>
  )
}

/**
 * Carrega sozinho ao chegar perto do fim; o botão faz o mesmo pelo teclado.
 * Depois de uma falha só o botão tenta de novo, para não repetir sem parar.
 */
function MoreButton({ busy, failed, onMore }: { busy: boolean; failed: boolean; onMore: () => void }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLButtonElement>(null)
  const more = useRef(onMore)
  useEffect(() => {
    more.current = onMore
  })

  useEffect(() => {
    if (busy || failed || !ref.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) more.current()
      },
      { rootMargin: '600px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [busy, failed])

  return (
    <div className="flex flex-col items-center gap-2">
      {failed && (
        <p role="alert" className="text-sm text-soft">
          {t('library.error')}
        </p>
      )}
      <button ref={ref} type="button" disabled={busy} onClick={onMore} className={`${BUTTON} bg-control`}>
        {t(busy ? 'common.loading' : failed ? 'common.retry' : 'library.more')}
      </button>
    </div>
  )
}
