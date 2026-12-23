import { useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowDownUp, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLibraryPages, useTags } from '../app/library'
import { useMedia } from '../app/media'
import { useDelayed } from '../app/useDelayed'
import { yamtrackUrl } from '../app/yamtrack'
import { FilterPanel } from '../components/FilterPanel'
import { ShelfGrid } from '../components/shelf/ShelfGrid'
import { Notice } from '../components/states'
import { MenuContent, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from '../components/ui/menu'
import { activeFilters, parseLibrarySearch, SORTS, type LibrarySearch } from './library-search'

const TYPING = 250
const BUTTON = 'flex h-11 flex-none items-center gap-2 rounded-lg px-4 text-sm font-semibold'

export function Library() {
  const { t } = useTranslation()
  const { media } = useMedia()
  const navigate = useNavigate()
  const search = parseLibrarySearch(useSearch({ strict: false }))
  const update = (change: Partial<LibrarySearch>) =>
    void navigate({
      to: '/biblioteca',
      search: (previous) => ({ ...previous, focus: undefined, ...change }),
      replace: true,
    })

  // O campo é dono do texto enquanto se digita; `written` é o que ele pôs no endereço.
  const [typed, setTyped] = useState(search.q ?? '')
  const written = useRef(search.q ?? '')
  useEffect(() => {
    // O endereço mudou por fora (link do menu, por exemplo): o campo acompanha.
    const q = search.q ?? ''
    if (q === written.current) return
    written.current = q
    setTyped(q)
  }, [search.q])
  useEffect(() => {
    if (typed === written.current) return
    const timer = setTimeout(() => {
      written.current = typed
      update({ q: typed || undefined })
    }, TYPING)
    return () => clearTimeout(timer)
  }, [typed, search.q]) // eslint-disable-line react-hooks/exhaustive-deps

  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!search.focus) return
    field.current?.focus()
    update({})
  }, [search.focus]) // eslint-disable-line react-hooks/exhaustive-deps

  const [open, setOpen] = useState(false)
  const panel = useId()
  const tags = useTags()
  const pages = useLibraryPages(media, search)
  const first = pages.data?.pages[0]
  const titles = pages.data?.pages.flatMap((page) => page.results)
  const active = activeFilters(search)
  const narrowed = active > 0 || !!search.q
  const slow = useDelayed(!pages.data && !pages.isError)

  const clear = () => {
    written.current = ''
    setTyped('')
    update({ q: undefined, status: undefined, min: undefined, unrated: undefined, fav: undefined, tags: undefined })
  }

  return (
    <div className="flex flex-col gap-4 px-3 py-4 md:px-7">
      <div className="flex gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-lg bg-panel px-4 focus-within:outline-2 focus-within:outline-ink">
          <Search size={18} aria-hidden="true" className="flex-none text-quiet" />
          <span className="sr-only">{t('library.search')}</span>
          <input
            ref={field}
            type="search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={t('library.search')}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-quiet"
          />
        </label>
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
        {narrowed && (
          <button type="button" onClick={clear} className={`${BUTTON} text-soft hover:bg-control`}>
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
            <button type="button" onClick={clear} className={`${BUTTON} bg-ink text-sidebar`}>
              {t('library.clear')}
            </button>
          </Notice>
        )
      ) : (
        (titles || slow) && <ShelfGrid titles={titles} />
      )}

      {pages.hasNextPage && !pages.isPlaceholderData && (
        <MoreButton
          busy={pages.isFetchingNextPage}
          failed={pages.isFetchNextPageError}
          onMore={() => void pages.fetchNextPage()}
        />
      )}
    </div>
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
