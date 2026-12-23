// Gravações: a tela muda na hora e volta atrás se o servidor recusar.
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { Title } from '../components/title'
import { useNotify } from './notify'
import { SessionExpired, unwrap } from './session'

type Change = components['schemas']['PatchedTitleChange']
type Titles = { results: Title[] }

/** Aplica a mudança ao título em todas as listas guardadas, simples ou em páginas. */
function patchTitles(client: QueryClient, id: number, change: Partial<Title>) {
  const patch = <T extends Titles>(list: T): T => ({
    ...list,
    results: list.results.map((title) => (title.id === id ? { ...title, ...change } : title)),
  })
  client.setQueriesData<Titles | { pages: Titles[] }>({ queryKey: ['library'] }, (data) => {
    if (!data) return data
    return 'pages' in data ? { ...data, pages: data.pages.map(patch) } : patch(data)
  })
}

/** Refaz as listas: filtros e ordenação podem ter mudado de resultado. */
export function useRefreshLibrary() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: ['library'] })
    void client.invalidateQueries({ queryKey: ['tags'] })
  }
}

export function useTitleChange() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ title, change }: { title: Title; change: Change }) =>
      unwrap(
        await api.PATCH('/api/shelfaware/v1/items/{item_id}/', {
          params: { path: { item_id: title.id } },
          body: change,
        }),
      ),
    onMutate: async ({ title, change }) => {
      // Uma leitura em andamento traria o valor antigo por cima.
      await client.cancelQueries({ queryKey: ['library'] })
      patchTitles(client, title.id, change)
    },
    onSuccess: (saved) => {
      patchTitles(client, saved.id, saved)
      void client.invalidateQueries({ queryKey: ['tags'] })
    },
    onError: (error, { title, change }) => {
      if (error instanceof SessionExpired) return
      // Volta só o que esta gravação mudou.
      patchTitles(client, title.id, {
        ...('favorite' in change && { favorite: title.favorite }),
        ...('tags' in change && { tags: title.tags }),
      })
      notify(t('card.saveFailed', { title: title.title }))
      // O título pode ter sido removido em outro lugar.
      refresh()
    },
  })
}
