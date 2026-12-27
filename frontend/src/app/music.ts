// Os dados de Músicas: as páginas, a busca e as gravações, com "Desfazer".
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { AskWhenContext } from './askWhen'
import { useRefreshLibrary } from './changes'
import { useNotify, type NoticeAction } from './notify'
import { endSession, HttpError, SessionExpired, unwrap } from './session'

export type Song = components['schemas']['Song']
export type Songs = components['schemas']['Songs']
export type AlbumPage = components['schemas']['AlbumPage']
export type AlbumTrack = components['schemas']['AlbumTrack']
export type ArtistPage = components['schemas']['ArtistPage']
export type TrackPage = components['schemas']['TrackPage']
export type AlbumCardData = components['schemas']['AlbumCard']
export type Credit = components['schemas']['Credit']
export type AlbumChange = components['schemas']['PatchedAlbumChange']
export type TrackChange = components['schemas']['PatchedTrackChange']
export type Lyrics = components['schemas']['Lyrics']
export type SongStatus = Song['status']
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

export type SongFilters = { q?: string; status?: SongStatus[]; favorite?: boolean; scored?: boolean }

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
    done(message: string, title: string, token?: string | null, other?: NoticeAction) {
      notify(message, token ? { label: t('common.undo'), run: () => void undo(token, title) } : undefined, other)
      refresh()
    },
    failed(error: Error) {
      if (error instanceof SessionExpired) return
      const busy = error instanceof HttpError && error.status === 503
      notify(t(busy ? 'music.busy' : 'music.failed'))
    },
  }
}

/** Sem `date` vale agora; `null` é sem data. */
export type AlbumAction =
  | { kind: 'change'; change: AlbumChange }
  | { kind: 'hear'; date: string | null; missing: boolean }
  | { kind: 'want' }

/** O álbum é um atalho: o que se marca aqui vai para as músicas dele. */
export function useAlbumAction(album: { mbid: string; title: string }) {
  const client = useQueryClient()
  const saved = useSaved()
  const { t } = useTranslation()
  const params = { path: { mbid: album.mbid } }

  const send = async (action: AlbumAction) => {
    if (action.kind === 'change') {
      return unwrap(await api.PATCH('/api/shelfaware/v1/music/albums/{mbid}/', { params, body: action.change }))
    }
    if (action.kind === 'want') {
      return unwrap(await api.POST('/api/shelfaware/v1/music/albums/{mbid}/wanted/', { params }))
    }
    const { date, missing } = action
    return unwrap(await api.POST('/api/shelfaware/v1/music/albums/{mbid}/hearings/', { params, body: { date, missing } }))
  }

  return useMutation({
    mutationFn: send,
    onSuccess: (done, action) => {
      // A página que voltou já é a nova: a tela não espera por outra consulta.
      client.setQueryData(['music', 'album', album.mbid], done.album)
      const { title } = album
      const message =
        action.kind === 'hear' ? 'music.albumHeard' : action.kind === 'change' ? 'music.saved' : done.undo ? 'music.albumWanted' : 'music.allThere'
      saved.done(t(message, { title }), title, done.undo)
    },
    onError: saved.failed,
  })
}

export type TrackAction =
  | { kind: 'change'; change: TrackChange; message?: string }
  | { kind: 'hear' }
  | { kind: 'move'; id: number; date: string | null }
  | { kind: 'unhear'; id: number }
  | { kind: 'remove' }

type TrackChanged = components['schemas']['TrackChanged']

const DOUBLE = 800

/** Tudo o que se grava de uma música passa por aqui, em qualquer tela. */
export function useTrackAction({ mbid, title }: { mbid: string; title: string }) {
  const client = useQueryClient()
  const saved = useSaved()
  const askWhen = useContext(AskWhenContext)
  const { t } = useTranslation()
  const params = { path: { mbid } }
  const hearing = (id: number) => ({ params: { path: { hearing_id: id } } })

  const pressed = useRef(0)

  const send = async (action: TrackAction): Promise<TrackChanged & { hearing?: number }> => {
    switch (action.kind) {
      case 'change':
        return unwrap(await api.PATCH('/api/shelfaware/v1/music/tracks/{mbid}/', { params, body: action.change }))
      case 'hear':
        return unwrap(await api.POST('/api/shelfaware/v1/music/tracks/{mbid}/hearings/', { params, body: {} }))
      case 'move':
        return unwrap(
          await api.PATCH('/api/shelfaware/v1/music/hearings/{hearing_id}/', { ...hearing(action.id), body: { date: action.date } }),
        )
      case 'unhear':
        return unwrap(await api.DELETE('/api/shelfaware/v1/music/hearings/{hearing_id}/', hearing(action.id)))
    }
    return unwrap(await api.DELETE('/api/shelfaware/v1/music/tracks/{mbid}/', { params }))
  }

  const said = (action: TrackAction, times: number) => {
    if (action.kind === 'hear') return t(times > 1 ? 'music.heardAgainToday' : 'music.heardToday', { title })
    if (action.kind === 'move') return t('music.hearingMoved')
    if (action.kind === 'unhear') return t('music.hearingRemoved')
    if (action.kind === 'remove') return t('music.removed', { title })
    return action.message ?? t('music.saved', { title })
  }

  const mutation = useMutation({
    mutationFn: send,
    onSuccess: (done, action) => {
      client.setQueryData(['music', 'track', mbid], done.track)
      // Ouvida num clique, hoje: outro dia se diz depois, no próprio aviso.
      const id = done.hearing
      const move =
        id === undefined
          ? undefined
          : {
              label: t('music.changeDate'),
              run: () =>
                askWhen({
                  heading: title,
                  question: t('music.askHeard'),
                  run: (date) => mutation.mutate({ kind: 'move', id, date }),
                }),
            }
      saved.done(said(action, done.track.hearings.length), title, done.undo, move)
    },
    onError: saved.failed,
  })

  return {
    isPending: mutation.isPending,
    mutate: mutation.mutate,
    /** Um clique duplo é uma vez só: aqui o servidor responde antes do segundo toque. */
    hear() {
      if (mutation.isPending || Date.now() - pressed.current < DOUBLE) return
      pressed.current = Date.now()
      mutation.mutate({ kind: 'hear' })
    },
  }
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
      // O ajuste da letra era do vídeo de antes.
      client.setQueryData<TrackPage>(['music', 'track', mbid], (track) => track && { ...track, video, lyrics_shift: 0 }),
    onError: (error) => {
      // O endereço recusado é dito junto do campo.
      const refused = error instanceof HttpError && error.status === 400
      if (!refused && !(error instanceof SessionExpired)) notify(t('music.failed'))
    },
  })
}

/** Adianta ou atrasa a letra em relação ao vídeo ligado, em milissegundos. */
export function useShiftLyrics(mbid: string) {
  const client = useQueryClient()
  const notify = useNotify()
  const { t } = useTranslation()
  const key = ['music', 'track', mbid]

  return useMutation({
    // Um toque depois do outro: gravados na ordem, vale o último.
    scope: { id: `lyrics-shift-${mbid}` },
    mutationFn: async (shift: number) =>
      done(
        await api.PATCH('/api/shelfaware/v1/music/tracks/{mbid}/video/', { params: { path: { mbid } }, body: { shift } }),
      ),
    onMutate: (shift) =>
      client.setQueryData<TrackPage>(key, (track) => track && { ...track, lyrics_shift: shift }),
    onError: (error) => {
      void client.invalidateQueries({ queryKey: key })
      if (!(error instanceof SessionExpired)) notify(t('music.failed'))
    },
  })
}
