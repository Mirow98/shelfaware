// Os dados de Músicas: as páginas, a busca e as gravações, com "Desfazer".
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { endSession, HttpError, SessionExpired, unwrap } from './session'

export type Song = components['schemas']['Song']
export type Songs = components['schemas']['Songs']
export type AlbumPage = components['schemas']['AlbumPage']
export type ArtistPage = components['schemas']['ArtistPage']
export type TrackPage = components['schemas']['TrackPage']
export type AlbumCardData = components['schemas']['AlbumCard']
export type Credit = components['schemas']['Credit']
export type AlbumChange = components['schemas']['PatchedAlbumChange']
export type TrackChange = components['schemas']['PatchedTrackChange']
export type Lyrics = components['schemas']['Lyrics']
export type AlbumStatus = components['schemas']['AlbumAdd']['status']
export type SearchKind = 'albums' | 'artists' | 'tracks'

const PAGE = 40

/**
 * O MusicBrainz recusa pedidos quando está cheio, e o servidor continua tentando
 * depois de responder: a tela pergunta de novo antes de desistir.
 */
export const BUSY = { retries: 4, delay: 2000 }

const whenBusy = {
  retry: (failures: number, error: Error) =>
    error instanceof HttpError && error.status === 503 && failures < BUSY.retries,
  retryDelay: () => BUSY.delay,
}

export type SongFilters = { q?: string; status?: string[]; favorite?: boolean; scored?: boolean }

export function useSongPages(filters: SongFilters) {
  return useInfiniteQuery({
    queryKey: ['music', 'songs', filters],
    queryFn: async ({ pageParam }) =>
      unwrap(
        await api.GET('/api/shelfaware/v1/music/songs/', {
          params: { query: { ...filters, offset: pageParam, limit: PAGE } },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next_offset ?? undefined,
    placeholderData: keepPreviousData,
  })
}

export function useAlbum(mbid: string) {
  return useQuery({
    queryKey: ['music', 'album', mbid],
    ...whenBusy,
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/music/albums/{mbid}/', { params: { path: { mbid } } })),
  })
}

export function useArtist(mbid: string) {
  return useQuery({
    queryKey: ['music', 'artist', mbid],
    ...whenBusy,
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/music/artists/{mbid}/', { params: { path: { mbid } } })),
  })
}

export function useTrack(mbid: string) {
  return useQuery({
    queryKey: ['music', 'track', mbid],
    ...whenBusy,
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/music/tracks/{mbid}/', { params: { path: { mbid } } })),
  })
}

/** Um grupo da busca no catálogo; os três vêm separados para não esperar um pelo outro. */
export function useMusicSearch(kind: SearchKind, q: string) {
  return useQuery({
    queryKey: ['music', 'search', kind, q],
    ...whenBusy,
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/music/search/', { params: { query: { kind, q } } })),
    enabled: !!q,
  })
}

/**
 * Com um painel aberto sobre um card, as listas esperam: um filtro ligado tiraria
 * o card, e o painel junto. Devolve se é para esperar.
 */
export const HoldLists = createContext<(() => boolean) | null>(null)

/** Avisa do que deu certo, com "Desfazer" quando há como, e do que não deu. */
function useSaved() {
  const client = useQueryClient()
  const notify = useNotify()
  const everything = useRefreshLibrary()
  const hold = useContext(HoldLists)
  const { t } = useTranslation()

  const refresh = () => {
    if (!hold?.()) return everything()
    void client.invalidateQueries({ queryKey: ['music', 'album'] })
    void client.invalidateQueries({ queryKey: ['music', 'track'] })
  }

  const undo = async (token: string, title: string) => {
    try {
      const { response } = await api.POST('/api/shelfaware/v1/music/undo/', { body: { token } })
      if (response.status === 401 || response.status === 403) return endSession(client)
      notify(t(response.ok ? 'quick.undone' : 'quick.undoFailed', { title }))
    } catch {
      notify(t('quick.undoFailed', { title }))
    }
    refresh()
  }

  return {
    done(message: string, title: string, token?: string | null) {
      notify(message, token ? { label: t('common.undo'), run: () => void undo(token, title) } : undefined)
      refresh()
    },
    failed(error: Error) {
      if (error instanceof SessionExpired) return
      const busy = error instanceof HttpError && error.status === 503
      notify(t(busy ? 'music.busy' : 'music.failed'))
    },
  }
}

export type AlbumAction =
  | { kind: 'add'; status: AlbumStatus; date?: string | null }
  | { kind: 'change'; change: AlbumChange; message?: string }
  | { kind: 'again'; date: string | null }
  | { kind: 'unhear'; id: number }
  | { kind: 'remove' }

/** Tudo o que se grava de um álbum passa por aqui. */
export function useAlbumAction(album: { mbid: string; title: string }) {
  const client = useQueryClient()
  const saved = useSaved()
  const { t } = useTranslation()
  const path = { mbid: album.mbid }

  const send = async (action: AlbumAction) => {
    if (action.kind === 'add') {
      const { status, date } = action
      return unwrap(
        await api.POST('/api/shelfaware/v1/music/albums/{mbid}/', {
          params: { path },
          body: { status, ...(date !== undefined && { date }) },
        }),
      )
    }
    if (action.kind === 'change') {
      return unwrap(await api.PATCH('/api/shelfaware/v1/music/albums/{mbid}/', { params: { path }, body: action.change }))
    }
    if (action.kind === 'again') {
      return unwrap(
        await api.POST('/api/shelfaware/v1/music/albums/{mbid}/hearings/', { params: { path }, body: { date: action.date } }),
      )
    }
    const { response } =
      action.kind === 'remove'
        ? await api.DELETE('/api/shelfaware/v1/music/albums/{mbid}/', { params: { path } })
        : await api.DELETE('/api/shelfaware/v1/music/hearings/{hearing_id}/', { params: { path: { hearing_id: action.id } } })
    if (response.status === 401 || response.status === 403) throw new SessionExpired()
    if (!response.ok) throw new HttpError(response.status)
    return null
  }

  return useMutation({
    mutationFn: send,
    onSuccess: (done, action) => {
      // A página que voltou já é a nova: a tela não espera por outra consulta.
      if (done) client.setQueryData(['music', 'album', album.mbid], done.album)
      const { title } = album
      const message =
        action.kind === 'add'
          ? t('music.added', { title })
          : action.kind === 'remove'
            ? t('music.removed', { title })
            : action.kind === 'unhear'
              ? t('music.hearingRemoved')
              : (action.kind === 'change' && action.message) || t('music.saved', { title })
      saved.done(message, title, done?.undo)
    },
    onError: saved.failed,
  })
}

export function useTrackAction() {
  const client = useQueryClient()
  const saved = useSaved()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ mbid, change }: { mbid: string; title: string; change: TrackChange }) =>
      unwrap(await api.PATCH('/api/shelfaware/v1/music/tracks/{mbid}/', { params: { path: { mbid } }, body: change })),
    onSuccess: (done, { mbid, title }) => {
      client.setQueryData(['music', 'track', mbid], done.track)
      saved.done(t('music.saved', { title }), title, done.undo)
    },
    onError: saved.failed,
  })
}

/** Liga e desliga Músicas para a pessoa. */
export function useShowMusic() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async (shown: boolean) =>
      unwrap(await api.PUT('/api/shelfaware/v1/music/shown/', { body: { shown } })),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['me'] })
      refresh()
    },
    onError: () => notify(t('music.failed')),
  })
}

/** O que o servidor responde sem corpo: ou deu certo, ou é um erro. */
function done({ response }: { response: Response }) {
  if (response.status === 401 || response.status === 403) throw new SessionExpired()
  if (!response.ok) throw new HttpError(response.status)
}

/** A letra vem à parte: a página da música não espera o LRCLIB. */
export function useLyrics(mbid: string) {
  return useQuery({
    queryKey: ['lyrics', mbid],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/music/tracks/{mbid}/lyrics/', { params: { path: { mbid } } })),
  })
}

/** Guarda a letra da pessoa; `null` volta à original. */
export function useSaveLyrics(mbid: string) {
  const client = useQueryClient()
  const notify = useNotify()
  const { t } = useTranslation()
  const params = { path: { mbid } }

  return useMutation({
    mutationFn: async (text: string | null) =>
      done(
        text === null
          ? await api.DELETE('/api/shelfaware/v1/music/tracks/{mbid}/lyrics/', { params })
          : await api.PUT('/api/shelfaware/v1/music/tracks/{mbid}/lyrics/', { params, body: { text } }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['lyrics', mbid] }),
    onError: (error) => {
      if (!(error instanceof SessionExpired)) notify(t('music.failed'))
    },
  })
}

/** Liga o vídeo do endereço à música; `null` tira o que há. Devolve o ID que ficou. */
export function useSaveVideo(mbid: string) {
  const client = useQueryClient()
  const notify = useNotify()
  const { t } = useTranslation()
  const params = { path: { mbid } }

  return useMutation({
    mutationFn: async (url: string | null) => {
      if (url === null) {
        done(await api.DELETE('/api/shelfaware/v1/music/tracks/{mbid}/video/', { params }))
        return null
      }
      return unwrap(await api.PUT('/api/shelfaware/v1/music/tracks/{mbid}/video/', { params, body: { url } })).video
    },
    onSuccess: (video) =>
      client.setQueryData<TrackPage>(['music', 'track', mbid], (track) => track && { ...track, video }),
    onError: (error) => {
      // O endereço recusado é dito junto do campo.
      const refused = error instanceof HttpError && error.status === 400
      if (!refused && !(error instanceof SessionExpired)) notify(t('music.failed'))
    },
  })
}
