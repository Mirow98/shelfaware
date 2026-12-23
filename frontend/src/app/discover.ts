// Descobrir: o que começar e o que está em alta, e as respostas a cada sugestão.
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components, paths } from '../api/schema'
import type { Base } from '../routes/discover-search'
import { useRefreshLibrary } from './changes'
import { mediaQuery } from './home'
import { useNotify } from './notify'
import { endSession, HttpError, SessionExpired, unwrap } from './session'
import { readStored, writeStored } from './storage'

type Schema = components['schemas']
export type Discover = Schema['Discover']
export type Suggestion = Schema['Suggestion']
export type Featured = Schema['Featured']
export type Shelf = Schema['SuggestionShelf']
export type Reason = Schema['SuggestionReason']
export type Ranked = Schema['Ranked']
export type Dismissed = Schema['Dismissed']
export type SuggestedMedia = Schema['SuggestedMediaEnum']
export type Completion = Schema['Completion']
export type Picked = Schema['Picked']
export type Draw = Schema['Pick']
export type DrawAnswers = Omit<NonNullable<paths['/api/shelfaware/v1/discover/pick/']['get']['parameters']['query']>, 'seen'>

/** As mídias que têm sugestões. */
export const SUGGESTED: SuggestedMedia[] = ['movie', 'tv', 'anime', 'game']
export const MODES = ['all', 'taste', 'genres'] as const
export type Mode = (typeof MODES)[number]

/** O que basta saber de um título para responder sobre ele. */
export type Target = Pick<Suggestion, 'media_type' | 'source' | 'media_id' | 'title'>

export const keyOf = (title: Pick<Target, 'media_type' | 'source' | 'media_id'>) =>
  `${title.media_type}/${title.source}/${title.media_id}`

// O servidor aceita até aqui; muito antes disso a lista já deu a volta.
const PAGES = 10_000

/** Qual leva de vinte está no destaque. Guardada: é a mesma no Início. */
export function useDiscoverPage() {
  const [page, setPage] = useState(() => {
    const stored = Number(readStored('discover.page'))
    return Number.isInteger(stored) && stored > 0 ? stored % PAGES : 0
  })
  const renew = () => {
    const next = (page + 1) % PAGES
    writeStored('discover.page', String(next))
    setPage(next)
  }
  return { page, renew }
}

export function useDiscover(media: string, base: Base, page: number) {
  return useQuery({
    queryKey: ['discover', 'screen', media, base, page],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/discover/', { params: { query: { ...mediaQuery(media), base, page } } }),
      ),
    // Ao trocar de base ou de mídia a tela não esvazia.
    placeholderData: keepPreviousData,
    // Na primeira carga as listas ainda estão sendo buscadas: pergunta de novo.
    refetchInterval: (query) => (query.state.data?.preparing ? 10_000 : false),
  })
}

export function useRanking(media: SuggestedMedia, mode: Mode, genres: string[]) {
  const genre = mode === 'genres' && genres.length ? [...genres].sort() : undefined
  return useQuery({
    queryKey: ['discover', 'ranking', media, mode, genre ?? null],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/discover/ranking/', { params: { query: { media, mode, genre } } }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.preparing ? 10_000 : false),
  })
}

export type Reply =
  | { kind: 'planned' }
  /** `date` nula é "sem data"; `score` nula, "sem nota". */
  | { kind: 'seen'; date: string | null; score: number | null }
  /** "Agora não": sai por uma semana. */
  | { kind: 'later' }
  | { kind: 'never' }

/** Desfaz uma resposta. */
export type Undo = () => Promise<void>

/**
 * Responder a uma sugestão. O título sai da tela na hora, sem esperar o
 * servidor; se ele recusar, volta.
 */
export function useAnswers() {
  const client = useQueryClient()
  const notify = useNotify()
  const refreshLibrary = useRefreshLibrary()
  const { t } = useTranslation()
  const [replies, setReplies] = useState<ReadonlyMap<string, Reply['kind']>>(new Map())

  const mark = (key: string, kind: Reply['kind'] | null) =>
    setReplies((current) => {
      const next = new Map(current)
      if (kind) next.set(key, kind)
      else next.delete(key)
      return next
    })

  const refreshSuggestions = () => client.invalidateQueries({ queryKey: ['discover'] })

  /** O DELETE e o POST sem corpo: só interessa se deram certo. */
  const settled = (response: Response) => {
    if (response.status === 401 || response.status === 403) {
      endSession(client)
      return false
    }
    return response.ok
  }

  const bringBack = async (title: Target) => {
    const { response } = await api.DELETE('/api/shelfaware/v1/discover/dismissed/', {
      params: { query: { media_type: title.media_type, source: title.source, media_id: title.media_id } },
    })
    const done = settled(response)
    if (done) mark(keyOf(title), null)
    else notify(t('quick.undoFailed', { title: title.title }))
    await refreshSuggestions()
  }

  const remove = async (title: Target, entry: number) => {
    const { response } = await api.DELETE('/api/shelfaware/v1/entries/{media_type}/{entry_id}/', {
      params: { path: { media_type: title.media_type, entry_id: entry } },
    })
    const done = settled(response)
    if (done) mark(keyOf(title), null)
    notify(t(done ? 'quick.undone' : 'quick.undoFailed', { title: title.title }))
    refreshLibrary()
  }

  /** Devolve como desfazer; `null` quando não há o que desfazer. */
  const answer = async (title: Target, reply: Reply): Promise<Undo | null> => {
    const key = keyOf(title)
    const identity = { media_type: title.media_type, source: title.source, media_id: title.media_id }
    mark(key, reply.kind)
    try {
      if (reply.kind === 'never' || reply.kind === 'later') {
        const { response } = await api.POST('/api/shelfaware/v1/discover/dismissed/', {
          body: { ...identity, title: title.title, later: reply.kind === 'later' },
        })
        if (!settled(response)) throw new Error('dismiss failed')
        void refreshSuggestions()
        return () => bringBack(title)
      }
      const { title: saved, entry_id } = unwrap(
        await api.POST('/api/shelfaware/v1/library/', {
          body:
            reply.kind === 'planned'
              ? { ...identity, status: 'Planning' }
              : { ...identity, status: 'Completed', score: reply.score, date: reply.date },
        }),
      )
      refreshLibrary()
      if (entry_id === null) {
        notify(t('online.alreadyThere', { title: saved.title }))
        return null
      }
      return () => remove(title, entry_id)
    } catch (error) {
      mark(key, null)
      if (error instanceof SessionExpired) return null
      const provider = error instanceof HttpError && error.status === 503
      notify(t(provider ? 'card.providerFailed' : 'card.saveFailed', { title: title.title }))
      return null
    }
  }

  return { replies, answer, bringBack }
}

export type Answers = ReturnType<typeof useAnswers>

/** Sorteia um título para "Decidir por mim". `seen` são os já sorteados, o último no fim. */
export async function drawTitle(answers: DrawAnswers, seen: string[] = []): Promise<Draw> {
  return unwrap(
    await api.GET('/api/shelfaware/v1/discover/pick/', {
      params: { query: { ...answers, seen: seen.length ? seen : undefined } },
    }),
  )
}

/** O nome de um título na lista dos já sorteados. */
export const drawKey = (title: Pick<Target, 'media_type' | 'source' | 'media_id'>) =>
  `${title.source}:${title.media_type}:${title.media_id}`
