// A página de um episódio e o que a pessoa diz dele: nota, favorito e anotação.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { SessionExpired, unwrap } from './session'
import type { Identity, Season } from './titleData'

export type EpisodePage = components['schemas']['EpisodePage']
export type EpisodeRecord = components['schemas']['EpisodeRecord']
export type EpisodeChange = components['schemas']['PatchedEpisodeChange']

const key = ({ media_type, source, media_id }: Identity, code: string, lang: string) =>
  ['episode', media_type, source, media_id, code, lang]

export function useEpisodePage(identity: Identity, code: string, lang: string) {
  return useQuery({
    queryKey: key(identity, code, lang),
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/episodes/{code}/', {
          params: { path: { ...identity, code }, query: { lang } },
        }),
      ),
  })
}

/** O que o TMDB diz do episódio: pedido à parte, a página não espera por ele. */
export function useEpisodeCredits(identity: Identity, code: string) {
  return useQuery({
    queryKey: ['episode-credits', identity.media_type, identity.source, identity.media_id, code],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/episodes/{code}/credits/', {
          params: { path: { ...identity, code } },
        }),
      ),
    staleTime: 60 * 60 * 1000,
    // Sem resposta, a página fica como está.
    retry: false,
  })
}

type Save = { change: EpisodeChange; undone?: boolean }

/** Grava na hora o que mudou; o aviso desfaz devolvendo o que havia antes. */
export function useSaveEpisode(identity: Identity, code: string, lang: string) {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()
  const at = key(identity, code, lang)
  const put = (record: EpisodeRecord) =>
    client.setQueryData<EpisodePage>(at, (page) => page && { ...page, record })

  const message = (change: EpisodeChange) => {
    if (change.score !== undefined) return t(change.score === null ? 'card.scoreRemoved' : 'card.scoreSaved')
    if (change.favorite !== undefined) return t(change.favorite ? 'episodePage.favorited' : 'episodePage.unfavorited')
    return t('episodePage.noteSaved')
  }

  const mutation = useMutation({
    mutationFn: async ({ change }: Save) =>
      unwrap(
        await api.PATCH('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/episodes/{code}/', {
          params: { path: { ...identity, code }, query: { lang } },
          body: change,
        }),
      ),
    onMutate: async ({ change }) => {
      await client.cancelQueries({ queryKey: at })
      const before = client.getQueryData<EpisodePage>(at)?.record
      if (before) put({ ...before, ...change } as EpisodeRecord)
      return { before }
    },
    onSuccess: (record, { change, undone }, { before }) => {
      put(record)
      refresh()
      if (undone) return notify(t('episodePage.undone'))
      if (!before) return notify(message(change))
      // Só o que mudou volta: o resto pode ter mudado depois.
      const back = Object.fromEntries(Object.keys(change).map((field) => [field, before[field as keyof EpisodeRecord]]))
      notify(message(change), { label: t('common.undo'), run: () => mutation.mutate({ change: back, undone: true }) })
    },
    onError: (error, _, context) => {
      if (context?.before) put(context.before)
      if (error instanceof SessionExpired) return
      notify(t('episodePage.saveFailed'))
      refresh()
    },
  })

  return (change: EpisodeChange) => mutation.mutate({ change })
}

/** A nota de uma temporada de série: grava na hora, com "Desfazer". */
export function useSaveSeasonScore(identity: Identity, number: number) {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()
  const at = ['season', identity.media_type, identity.source, identity.media_id, number]
  const put = (score: number | null) => client.setQueryData<Season>(at, (season) => season && { ...season, score })

  const mutation = useMutation({
    mutationFn: async ({ score }: { score: number | null; undone?: boolean }) =>
      unwrap(
        await api.PATCH('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/seasons/{number}/', {
          params: { path: { ...identity, number } },
          body: { score },
        }),
      ),
    onMutate: async ({ score }) => {
      await client.cancelQueries({ queryKey: at })
      const before = client.getQueryData<Season>(at)?.score ?? null
      put(score)
      return { before }
    },
    onSuccess: (_, { score, undone }, { before }) => {
      refresh()
      if (undone) return notify(t('episodePage.undone'))
      notify(t(score === null ? 'card.scoreRemoved' : 'card.scoreSaved'), {
        label: t('common.undo'),
        run: () => mutation.mutate({ score: before, undone: true }),
      })
    },
    onError: (error, _, context) => {
      if (context) put(context.before)
      if (error instanceof SessionExpired) return
      notify(t('episodePage.saveFailed'))
      refresh()
    },
  })

  return (score: number | null) => mutation.mutate({ score })
}
