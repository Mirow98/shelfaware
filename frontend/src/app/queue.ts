// "Arrumar a fila": os jogos que a importação da Steam deixou nela sem nunca terem sido jogados.
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { SessionExpired, unwrap } from './session'

export function useUnplayed(enabled: boolean) {
  return useQuery({
    // Sob "library": o que muda a biblioteca refaz a contagem.
    queryKey: ['library', 'unplayed'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/queue/tidy/')),
    enabled,
  })
}

/** Move todos para "Adquirido", com o aviso que os traz de volta. */
export function useTidyQueue() {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()
  const failed = (error: unknown) => {
    if (error instanceof SessionExpired) return
    notify(t('tidy.failed'))
    refresh()
  }

  const back = useMutation({
    mutationFn: async (items: number[]) =>
      unwrap(await api.POST('/api/shelfaware/v1/queue/tidy/undo/', { body: { items } })),
    onSuccess: ({ restored }) => {
      notify(t('tidy.restored', { count: restored }))
      refresh()
    },
    onError: failed,
  })

  return useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/shelfaware/v1/queue/tidy/')),
    onSuccess: ({ items }) => {
      notify(t('tidy.done', { count: items.length }), { label: t('common.undo'), run: () => back.mutate(items) })
      refresh()
    },
    onError: failed,
  })
}
