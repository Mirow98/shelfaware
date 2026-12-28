import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useNotify } from './notify'
import { SessionExpired, unwrap } from './session'

type MediaType = components['schemas']['MediaTypeEnum']
export type ContinueTitle = components['schemas']['ContinueTitle']
export type Release = components['schemas']['Release']
export type Releases = components['schemas']['Releases']
export type Section = components['schemas']['Section']
export type HomeLayout = components['schemas']['HomeLayout']
export type Month = components['schemas']['Month']
export type MonthNumbers = components['schemas']['MonthNumbers']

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

/** Os números de um mês ("2026-12"; nulo é o corrente) e do anterior. */
export function useMonth(month: string | null, media: string) {
  return useQuery({
    queryKey: ['month', month, media],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/home/month/', {
          params: { query: { ...mediaQuery(media), ...(month && { month }) } },
        }),
      ),
    // Ao trocar de mês ou de mídia o quadro não esvazia.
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

// A ordem em que o servidor lista o que pode ser adicionado; as listas vêm depois.
const FIXED = ['month', 'continue', 'releases', 'discover', 'goals', 'planned', 'owned', 'recent', 'favorites']

const rank = ({ id }: Section) => (FIXED.includes(id) ? FIXED.indexOf(id) : FIXED.length)

/** A mesma disposição com outras seções em uso, sem esperar o servidor. */
function rearranged(layout: HomeLayout, ids: string[]): HomeLayout {
  const all = [...layout.sections, ...layout.available]
  return {
    ...layout,
    sections: ids.flatMap((id) => all.filter((section) => section.id === id)),
    available: all
      .filter((section) => !ids.includes(section.id))
      .sort((a, b) => rank(a) - rank(b) || (a.name ?? '').localeCompare(b.name ?? '')),
  }
}

const KEY = ['home-layout']
const PATH = '/api/shelfaware/v1/home/layout/'

/**
 * Grava a disposição: a tela muda na hora e, se o servidor recusar, volta ao que
 * está salvo. As gravações vão uma de cada vez, na ordem em que foram feitas.
 */
export function useLayoutChanges() {
  const client = useQueryClient()
  const notify = useNotify()
  const { t } = useTranslation()
  const current = () => client.getQueryData<HomeLayout>(KEY)

  const mutation = useMutation({
    mutationKey: KEY,
    scope: { id: 'home-layout' },
    // null volta ao padrão.
    mutationFn: async ({ ids }: { ids: string[] | null; previous: HomeLayout | undefined }) =>
      unwrap(ids ? await api.PUT(PATH, { body: { sections: ids } }) : await api.DELETE(PATH)),
    onSuccess: (saved) => {
      // Com outra gravação na fila, a tela já está adiante desta resposta.
      if (client.isMutating({ mutationKey: KEY }) === 1) client.setQueryData(KEY, saved)
    },
    onError: (error, { previous }) => {
      if (error instanceof SessionExpired) return
      client.setQueryData(KEY, previous)
      void client.invalidateQueries({ queryKey: KEY })
      notify(t('home.saveFailed'))
    },
  })

  const save = (ids: string[]) => {
    const previous = current()
    if (!previous) return
    // Uma leitura em andamento traria a ordem antiga por cima.
    void client.cancelQueries({ queryKey: KEY })
    client.setQueryData(KEY, rearranged(previous, ids))
    mutation.mutate({ ids, previous })
  }

  const restore = () => {
    const previous = current()
    if (!previous) return
    const before = previous.sections.map((section) => section.id)
    mutation.mutate({ ids: null, previous })
    notify(t('home.restored'), { label: t('common.undo'), run: () => save(before) })
  }

  return { save, restore }
}

/** O que cada estante extra pede à biblioteca. */
function shelfQuery(section: string) {
  if (section === 'planned') return { status: ['Planning' as const], sort: 'added' as const }
  if (section === 'owned') return { status: ['Owned' as const], sort: 'added' as const }
  if (section === 'recent') return { sort: 'finished' as const, finished: true }
  if (section === 'favorites') return { favorite: true, sort: 'score' as const }
  return { list: Number(section.slice('list:'.length)), sort: 'listed' as const }
}

export function useExtraShelf(section: string, media: string) {
  return useQuery({
    // Sob "library": as gravações dos cards já atualizam o que está ali.
    queryKey: ['library', 'shelf', section, media],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/library/', {
          params: {
            query: {
              ...mediaQuery(media),
              // Com "Todas", as músicas vão junto; numa lista do Yamtrack não entram.
              songs: (media === 'all' && !section.startsWith('list:')) || undefined,
              ...shelfQuery(section),
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  })
}
