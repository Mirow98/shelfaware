// Gravações: a tela muda na hora e volta atrás se o servidor recusar.
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { Title } from '../components/title'
import type { TitleData } from './titleData'
import { useNotify, type NoticeAction } from './notify'
import { HttpError, SessionExpired, unwrap } from './session'

type Change = components['schemas']['PatchedTitleChange']
type Titles = { results: Title[] }

/** Aplica a mudança ao título nas listas guardadas e na página dele. */
export function patchTitles(client: QueryClient, id: number, change: Partial<Title>) {
  const patch = <T extends Titles>(list: T): T => ({
    ...list,
    results: list.results.map((title) => (title.id === id ? { ...title, ...change } : title)),
  })
  client.setQueriesData<Titles | { pages: Titles[] }>({ queryKey: ['library'] }, (data) => {
    if (!data) return data
    return 'pages' in data ? { ...data, pages: data.pages.map(patch) } : patch(data)
  })
  client.setQueriesData<Titles>({ queryKey: ['continuing'] }, (data) => data && patch(data))
  client.setQueriesData<TitleData>({ queryKey: ['title'] }, (data) =>
    data?.title?.id === id ? { ...data, title: { ...data.title, ...change } } : data,
  )
}

/** Refaz as listas e as páginas: filtros, números e próximo episódio mudam. */
export function useRefreshLibrary() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: ['library'] })
    void client.invalidateQueries({ queryKey: ['lists'] })
    void client.invalidateQueries({ queryKey: ['music'] })
    void client.invalidateQueries({ queryKey: ['facets'] })
    void client.invalidateQueries({ queryKey: ['continuing'] })
    void client.invalidateQueries({ queryKey: ['releases'] })
    void client.invalidateQueries({ queryKey: ['month'] })
    void client.invalidateQueries({ queryKey: ['calendar'] })
    void client.invalidateQueries({ queryKey: ['dashboard'] })
    void client.invalidateQueries({ queryKey: ['discover'] })
    void client.invalidateQueries({ queryKey: ['home-layout'] })
    void client.invalidateQueries({ queryKey: ['tags'] })
    void client.invalidateQueries({ queryKey: ['title'] })
    void client.invalidateQueries({ queryKey: ['title-info'] })
    void client.invalidateQueries({ queryKey: ['season'] })
    void client.invalidateQueries({ queryKey: ['anime-episodes'] })
    void client.invalidateQueries({ queryKey: ['episode'] })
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
      await client.cancelQueries({ queryKey: ['continuing'] })
      await client.cancelQueries({ queryKey: ['title'] })
      // O status espera a resposta: pode depender do provedor, e mexe em
      // progresso e datas.
      const { status: _, date: __, ...now } = change
      patchTitles(client, title.id, now)
    },
    onSuccess: (saved) => {
      patchTitles(client, saved.id, saved)
      void client.invalidateQueries({ queryKey: ['tags'] })
    },
    onError: (error, { title, change }) => {
      if (error instanceof SessionExpired) return
      // Volta só o que esta gravação mudou.
      patchTitles(client, title.id, {
        ...('score' in change && { score: title.score }),
        ...('favorite' in change && { favorite: title.favorite }),
        ...('tags' in change && { tags: title.tags }),
        ...('played_on' in change && { played_on: title.played_on }),
      })
      const provider = error instanceof HttpError && error.status === 503
      notify(t(provider ? 'card.providerFailed' : 'card.saveFailed', { title: title.title }))
      // O título pode ter sido removido em outro lugar.
      refresh()
    },
  })
}

/** O "Desfazer" de quem guarda um título, desejado ou adquirido: volta ao status de antes. */
export function useStatusUndo() {
  const { t } = useTranslation()
  return (title: Title, patch: Change, back: (change: Change) => void): NoticeAction | undefined => {
    if (patch.status !== 'Owned' && patch.status !== 'Planning') return
    // Concluído sem data continua sem data: não se inventa o dia de hoje.
    const date = title.status === 'Completed' && !title.finished_at ? { date: null } : {}
    return { label: t('common.undo'), run: () => back({ status: title.status, ...date }) }
  }
}
