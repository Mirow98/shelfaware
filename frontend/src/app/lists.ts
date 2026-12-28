// As listas: o que se lê delas e o que se grava.
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { HttpError, SessionExpired, unwrap } from './session'

export type ListCard = components['schemas']['ListCard']
export type ListDetail = components['schemas']['ListDetail']
export type ListSection = components['schemas']['ListSection']
export type ListItem = components['schemas']['ListItem']
export type ListTitle = components['schemas']['ListTitle']
export type Rules = components['schemas']['Rules']
export type Goal = components['schemas']['Goal']
export type ListCreate = components['schemas']['ListCreate']
export type ListChange = components['schemas']['PatchedListChange']
export type ListAdd = components['schemas']['ListAdd']
export type Arranged = components['schemas']['ArrangedSection']
type LibraryType = components['schemas']['MediaTypeEnum']

const BASE = '/api/shelfaware/v1/lists/'

export function useLists() {
  return useQuery({
    queryKey: ['lists', 'index'],
    queryFn: async () => unwrap(await api.GET(BASE)),
  })
}

export function useList(id: number) {
  return useQuery({
    queryKey: ['lists', 'one', id],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/lists/{list_id}/', { params: { path: { list_id: id } } })),
  })
}

/** Quantos títulos um filtro deixa entrar hoje, e alguns deles. */
export function useListPreview(rules: Rules | null) {
  return useQuery({
    queryKey: ['lists', 'preview', rules],
    queryFn: async () => unwrap(await api.POST('/api/shelfaware/v1/lists/preview/', { body: rules! })),
    enabled: !!rules,
    placeholderData: keepPreviousData,
  })
}

type Answer = { data?: unknown; error?: unknown; response: Response }

/** Várias respostas não têm corpo: basta saber que deu certo. */
function answered<T>({ data, error, response }: Answer): T {
  return unwrap({ data: response.ok ? ((data ?? true) as T) : undefined, error, response })
}

/** Os motivos de recusa que têm um texto próprio. */
const REASONS = ['unknown_user', 'bad_dates', 'automatic_goal', 'automatic', 'owner_only', 'goal_not_running'] as const

export function useListError() {
  const { t } = useTranslation()
  return (error: unknown): string => {
    if (error instanceof HttpError && error.status === 503) return t('lists.error.provider_unavailable')
    const reason = REASONS.find((one) => error instanceof HttpError && error.reason === one)
    return t(reason ? `lists.error.${reason}` : 'lists.error.failed')
  }
}

/** Grava e refaz o que mostra listas: o índice, a lista, o Início e o Calendário. */
export function useListWrites() {
  const notify = useNotify()
  const describe = useListError()
  const refresh = useRefreshLibrary()

  const write = useMutation({
    mutationFn: async (act: () => Promise<unknown>) => act(),
    // Uma de cada vez: a ordem em que foram feitas é a que vale.
    scope: { id: 'list-writes' },
    onError: (error) => {
      if (!(error instanceof SessionExpired)) notify(describe(error))
    },
    onSettled: refresh,
  })

  /** Para quem trata o erro pelo aviso e só precisa saber se deu certo. */
  const run = async <T,>(act: () => Promise<T>): Promise<T | undefined> => {
    try {
      return (await write.mutateAsync(act)) as T
    } catch {
      return undefined
    }
  }

  const path = (list_id: number) => ({ params: { path: { list_id } } })
  const item = (list_id: number, item_id: number) => ({ params: { path: { list_id, item_id } } })

  return {
    pending: write.isPending,
    create: (body: ListCreate) => run(async () => unwrap(await api.POST(BASE, { body }))),
    change: (id: number, body: ListChange) =>
      run(async () => answered<true>(await api.PATCH('/api/shelfaware/v1/lists/{list_id}/', { ...path(id), body }))),
    remove: (id: number) =>
      run(async () => answered<true>(await api.DELETE('/api/shelfaware/v1/lists/{list_id}/', path(id)))),
    favorite: (id: number, favorite: boolean) =>
      run(async () => {
        const url = '/api/shelfaware/v1/lists/{list_id}/favorite/'
        return answered<true>(favorite ? await api.PUT(url, path(id)) : await api.DELETE(url, path(id)))
      }),
    add: (id: number, body: ListAdd) =>
      run(async () => unwrap(await api.POST('/api/shelfaware/v1/lists/{list_id}/items/', { ...path(id), body }))),
    takeOut: (id: number, itemId: number) =>
      run(async () =>
        answered<true>(await api.DELETE('/api/shelfaware/v1/lists/{list_id}/items/{item_id}/', item(id, itemId))),
      ),
    count: (id: number, itemId: number, counted: boolean) =>
      run(async () => {
        const url = '/api/shelfaware/v1/lists/{list_id}/items/{item_id}/counted/'
        return answered<true>(counted ? await api.PUT(url, item(id, itemId)) : await api.DELETE(url, item(id, itemId)))
      }),
    /** Grava o título como concluído; quem não o tem passa a ter. */
    finish: (title: ListItem, date: string | null) =>
      run(async () =>
        unwrap<object>(
          title.in_library
            ? await api.PATCH('/api/shelfaware/v1/items/{item_id}/', {
                params: { path: { item_id: title.id } },
                body: { status: 'Completed', date },
              })
            : await api.POST('/api/shelfaware/v1/library/', {
                body: {
                  media_type: title.media_type as LibraryType,
                  source: title.source,
                  media_id: title.media_id,
                  status: 'Completed',
                  date,
                },
              }),
        ),
      ),
    arrange: (id: number, sections: Arranged[]) =>
      run(async () =>
        answered<true>(await api.PUT('/api/shelfaware/v1/lists/{list_id}/order/', { ...path(id), body: { sections } })),
      ),
  }
}
