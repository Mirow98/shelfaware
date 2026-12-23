import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { LibrarySearch } from '../routes/library-search'
import { unwrap } from './session'

type MediaType = components['schemas']['MediaTypeEnum']

const PAGE = 40

const mediaQuery = (media: string) => (media === 'all' ? {} : { media: media as MediaType })

/** Títulos da biblioteca: de uma mídia, ou de todas com 'all'. */
export function useLibrary(media: string) {
  return useQuery({
    queryKey: ['library', media],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/library/', { params: { query: mediaQuery(media) } })),
    // Ao trocar de mídia a estante não esvazia enquanto a resposta não chega.
    placeholderData: keepPreviousData,
  })
}

/** A biblioteca inteira, filtrada e ordenada, em páginas. */
export function useLibraryPages(media: string, search: LibrarySearch) {
  const filters = {
    ...mediaQuery(media),
    sort: search.sort ?? 'touched',
    q: search.q,
    status: search.status,
    min_score: search.min,
    unrated: search.unrated,
    favorite: search.fav,
    tag: search.tags,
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

export function useTags() {
  return useQuery({
    queryKey: ['tags'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/tags/')).results,
  })
}
