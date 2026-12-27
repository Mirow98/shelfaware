import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { LibrarySearch } from '../routes/library-search'
import { mediaQuery } from './home'
import { unwrap } from './session'

const PAGE = 40

/** A biblioteca inteira, filtrada e ordenada, em páginas. */
export function useLibraryPages(media: string, search: LibrarySearch) {
  const filters = {
    ...mediaQuery(media),
    // Com "Todas", as músicas favoritas e com nota vão junto.
    songs: media === 'all' || undefined,
    sort: search.sort ?? 'touched',
    q: search.q,
    status: search.status,
    min_score: search.min,
    unrated: search.unrated,
    favorite: search.fav,
    tag: search.tags,
    genre: search.genres,
    year_from: search.from,
    year_to: search.to,
    studio: search.studios,
    developer: search.developers,
    publisher: search.publishers,
    platform: search.platforms,
    played_on: search.played,
    steam: search.steam,
  }
  return useInfiniteQuery({
    queryKey: ['library', 'pages', filters],
    queryFn: async ({ pageParam }) =>
      unwrap(
        await api.GET('/api/shelfaware/v1/library/', {
          params: { query: { ...filters, offset: pageParam, limit: PAGE } },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next_offset ?? undefined,
    placeholderData: keepPreviousData,
  })
}

/** Os gêneros, empresas, plataformas e anos que há nos títulos da pessoa. */
export function useFacets(media: string) {
  return useQuery({
    queryKey: ['facets', media],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/library/facets/', { params: { query: mediaQuery(media) } })),
  })
}

export function useTags() {
  return useQuery({
    queryKey: ['tags'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/tags/')).results,
  })
}
