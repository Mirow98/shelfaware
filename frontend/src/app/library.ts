import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { unwrap } from './session'

type MediaType = components['schemas']['MediaTypeEnum']

/** Títulos da biblioteca: de uma mídia, ou de todas com 'all'. */
export function useLibrary(media: string) {
  return useQuery({
    queryKey: ['library', media],
    queryFn: async () => {
      const query = media === 'all' ? {} : { media: media as MediaType }
      return unwrap(await api.GET('/api/shelfaware/v1/library/', { params: { query } }))
    },
    // Ao trocar de mídia a estante não esvazia enquanto a resposta não chega.
    placeholderData: keepPreviousData,
  })
}
