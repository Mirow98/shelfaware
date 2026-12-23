import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { unwrap } from './session'

type MediaType = components['schemas']['MediaTypeEnum']

export const mediaQuery = (media: string) => (media === 'all' ? {} : { media: media as MediaType })

/** As seções do Início, na ordem, e as mídias que os menus oferecem. */
export function useHomeLayout() {
  return useQuery({
    queryKey: ['home-layout'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/home/layout/')),
  })
}

/** O que está em andamento e depois o que está pausado. */
export function useContinuing(media: string) {
  return useQuery({
    queryKey: ['continuing', media],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/home/continue/', { params: { query: mediaQuery(media) } })),
    // Ao trocar de mídia a estante não esvazia enquanto a resposta não chega.
    placeholderData: keepPreviousData,
  })
}
