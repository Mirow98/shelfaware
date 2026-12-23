import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { unwrap } from './session'

type MediaType = components['schemas']['MediaTypeEnum']
export type ContinueTitle = components['schemas']['ContinueTitle']
export type Release = components['schemas']['Release']
export type Releases = components['schemas']['Releases']

export const mediaQuery = (media: string) => (media === 'all' ? {} : { media: media as MediaType })

/** As seções do Início, na ordem, e as mídias que os menus oferecem. */
export function useHomeLayout() {
  return useQuery({
    queryKey: ['home-layout'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/home/layout/')),
  })
}

/**
 * O que continuar. Enquanto a tela está aberta, uma releitura pede os mesmos
 * títulos na mesma ordem: o card não sai de baixo do ponteiro depois de um
 * registro. A ordem nova vem ao voltar para o Início.
 */
export function useContinuing(media: string) {
  const onScreen = useRef<Record<string, number[]>>({})
  return useQuery({
    queryKey: ['continuing', media],
    queryFn: async () => {
      const keep = onScreen.current[media]
      const data = unwrap(
        await api.GET('/api/shelfaware/v1/home/continue/', { params: { query: { ...mediaQuery(media), keep } } }),
      )
      onScreen.current[media] = data.results.map((title) => title.id)
      return data
    },
    // Sem guardar ao sair da tela: a ordem antiga não reaparece na volta.
    gcTime: 0,
    // Ao trocar de mídia a estante não esvazia enquanto a resposta não chega.
    placeholderData: keepPreviousData,
  })
}

/** O próximo lançamento de cada título acompanhado. */
export function useReleases(media: string) {
  return useQuery({
    queryKey: ['releases', media],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/home/releases/', { params: { query: mediaQuery(media) } })),
    placeholderData: keepPreviousData,
  })
}
