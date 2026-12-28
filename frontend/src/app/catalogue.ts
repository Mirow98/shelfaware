// O catálogo online: buscar e acrescentar à biblioteca.
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { MediaType, Status } from '../routes/library-search'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { endSession, HttpError, SessionExpired, unwrap, type Me } from './session'

export type Result = components['schemas']['SearchResult']
/** O que basta saber de um título para acrescentá-lo. */
export type Addable = Pick<Result, 'media_type' | 'source' | 'media_id' | 'title'>
type Page = components['schemas']['Search']

/** O tipo do resultado, com o ano ou o aviso de que ainda não saiu (spec 0029). */
export const resultLine = (result: Result, t: TFunction) =>
  [t(`mediaOne.${result.media_type}`), result.unreleased ? t('online.unreleased') : result.year].filter(Boolean).join(', ')

/** Só busca depois de enviado o texto: nada vai ao provedor enquanto se digita. */
export function useCatalogue(media: MediaType, query: string) {
  const client = useQueryClient()
  return useInfiniteQuery({
    queryKey: ['search', media, query],
    queryFn: async ({ pageParam }) => {
      const page = unwrap(
        await api.GET('/api/shelfaware/v1/search/', { params: { query: { media, q: query, page: pageParam } } }),
      )
      // O servidor lembra o tipo buscado; a tela também.
      client.setQueryData<Me>(['me'], (me) => (me ? { ...me, last_search_type: media } : me))
      return page
    },
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.total_pages ? last.page + 1 : undefined),
    enabled: !!query,
    staleTime: 5 * 60 * 1000,
  })
}

export function useAdd() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()

  /** Marca o resultado, nas buscas já feitas, como estando ou não na biblioteca. */
  const mark = (result: Addable, item_id: number | null, status: Status | null) =>
    client.setQueriesData<InfiniteData<Page>>({ queryKey: ['search', result.media_type] }, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              results: page.results.map((one) =>
                one.media_id === result.media_id ? { ...one, item_id, status } : one,
              ),
            })),
          }
        : data,
    )

  // Fora de um useMutation: o resultado pode já ter saído da tela.
  const undo = async (result: Addable, entry: number) => {
    const { response } = await api.DELETE('/api/shelfaware/v1/entries/{media_type}/{entry_id}/', {
      params: { path: { media_type: result.media_type, entry_id: entry } },
    })
    if (response.status === 401 || response.status === 403) return endSession(client)
    if (response.ok) mark(result, null, null)
    notify(t(response.ok ? 'quick.undone' : 'quick.undoFailed', { title: result.title }))
    refresh()
  }

  return useMutation({
    mutationFn: async ({ result, status, date }: { result: Addable; status: Status; date?: string | null }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/library/', {
          body: {
            media_type: result.media_type,
            source: result.source,
            media_id: result.media_id,
            status,
            date,
          },
        }),
      ),
    onSuccess: ({ title, entry_id }, { result }) => {
      mark(result, title.id, title.status)
      refresh()
      if (entry_id === null) return notify(t('online.alreadyThere', { title: title.title }))
      notify(t('online.added', { title: title.title, status: t(`status.${title.status}`, { context: title.media_type }) }), {
        label: t('common.undo'),
        run: () => void undo(result, entry_id),
      })
    },
    onError: (error, { result }) => {
      if (error instanceof SessionExpired) return
      const provider = error instanceof HttpError && error.status === 503
      notify(t(provider ? 'card.providerFailed' : 'card.saveFailed', { title: result.title }))
    },
  })
}
