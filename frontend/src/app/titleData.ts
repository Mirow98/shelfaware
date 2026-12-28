// A página de um título: o que a pessoa fez (só banco) e o que o provedor diz,
// pedidos à parte para um provedor lento não segurar os dados de quem usa.
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { unwrap } from './session'

export type TitleData = components['schemas']['TitleData']
export type TitleInfo = components['schemas']['TitleInfo']
export type TitleCard = components['schemas']['TitleCard']
export type AnimeGroup = components['schemas']['AnimeGroup']
export type AnimeEntry = components['schemas']['AnimeEntry']
export type Season = components['schemas']['SeasonEpisodes']
export type Episode = components['schemas']['Episode']
export type AnimeEpisode = components['schemas']['AnimeEpisode']
export type Viewing = components['schemas']['Viewing']

/** O que identifica um título, na biblioteca ou fora dela. */
export type Identity = { media_type: string; source: string; media_id: string }

const key = (kind: string, { media_type, source, media_id }: Identity) => [kind, media_type, source, media_id]

/** O que a pessoa fez com o título: só o banco, por isso dá para buscar antes de abrir. */
export function titleQuery(identity: Identity) {
  return {
    queryKey: key('title', identity),
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/', {
          params: { path: identity },
        }),
      ),
  }
}

export function useTitleData(identity: Identity) {
  return useQuery(titleQuery(identity))
}

export function useTitleInfo(identity: Identity) {
  return useQuery({
    queryKey: key('title-info', identity),
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/info/', {
          params: { path: identity },
        }),
      ),
    staleTime: 5 * 60 * 1000,
  })
}

export function useAnimeEpisodes(mediaId: string, lang: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['anime-episodes', mediaId, lang],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/titles/anime/mal/{media_id}/episodes/', {
          params: { path: { media_id: mediaId }, query: { lang } },
        }),
      ),
  })
}

export function useSeason(identity: Identity, number: number) {
  return useQuery({
    queryKey: [...key('season', identity), number],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/titles/{media_type}/{source}/{media_id}/seasons/{number}/', {
          params: { path: { ...identity, number } },
        }),
      ),
  })
}
