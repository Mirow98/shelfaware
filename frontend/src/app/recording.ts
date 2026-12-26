// Gravações da página de um título: episódios, anime, rever e os detalhes de cada vez.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { Title } from '../components/title'
import { patchTitles, useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { useUndo } from './record'
import { endSession, HttpError, SessionExpired, unwrap } from './session'

type Recorded = components['schemas']['Recorded']
type EntryChange = components['schemas']['PatchedEntryChange']

/** O que uma gravação precisa saber do título antes dela. */
type Marked = Pick<Title, 'id' | 'title' | 'status'>

/** Algumas respostas não têm corpo. */
function check({ response, error }: { response: Response; error?: unknown }) {
  if (response.status === 401 || response.status === 403) throw new SessionExpired()
  if (!response.ok) throw new HttpError(response.status, error as { detail?: string } | undefined)
}

/** O que dizer quando uma gravação não passa. */
function useFailure() {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()

  return (error: Error, title: string) => {
    if (error instanceof SessionExpired) return
    const { status, reason } = error instanceof HttpError ? error : ({} as HttpError)
    const key =
      status === 503
        ? 'card.providerFailed'
        : reason === 'nothing_to_watch' || reason === 'not_released'
          ? 'quick.nothingToWatch'
          : reason === 'not_available'
            ? 'quick.notAvailable'
            : 'card.saveFailed'
    notify(t(key, { title }))
    // Mudou em outro lugar: a tela mostra como está.
    if (status === 404 || status === 409) refresh()
  }
}

/** Uma gravação que volta com "Desfazer". */
function useRecorded<T extends { title: Marked }>(
  send: (variables: T) => Promise<Recorded>,
  message: (done: Recorded) => string,
) {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const undo = useUndo()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: send,
    onSuccess: (done, { title }) => {
      patchTitles(client, done.title.id, done.title)
      refresh()
      // Só quando foi esta gravação que concluiu: rever não conclui nada.
      const finished = done.title.status === 'Completed' && title.status !== 'Completed'
      const completed = finished ? ` ${t('quick.completed')}` : ''
      notify(message(done) + completed, { label: t('common.undo'), run: () => void undo(done.title.id, done.undo) })
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

export function useWatchEpisode() {
  const { t } = useTranslation()
  return useRecorded(
    async ({ title, season, episode, date }: { title: Marked; season: number; episode: number; date?: string | null }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/seasons/{season}/episodes/{episode}/', {
          params: { path: { item_id: title.id, season, episode } },
          // Sem data no corpo, vale o momento em que o servidor grava.
          body: date === undefined ? undefined : { date },
        }),
      ),
    (done) =>
      t(done.season ? 'quick.done.series' : 'episode.specialDone', {
        title: done.title.title,
        season: done.season,
        episode: done.episode,
      }),
  )
}

export function useWatchReleased() {
  const { t } = useTranslation()
  return useRecorded(
    async ({ title, season }: { title: Title; season: number }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/seasons/{season}/watch-released/', {
          params: { path: { item_id: title.id, season } },
        }),
      ),
    (done) => t('episode.allDone', { title: done.title.title, count: done.amount }),
  )
}

export function useAnimeProgress() {
  const { t } = useTranslation()
  return useRecorded(
    async ({ title, to, date }: { title: Marked; to: number; date?: string | null }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/progress/', {
          params: { path: { item_id: title.id } },
          body: { to, date },
        }),
      ),
    (done) => t('episode.progress', { title: done.title.title, episode: done.episode }),
  )
}

export function useUnwatchEpisode() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ title, season, episode }: { title: Title; season: number; episode: number }) =>
      unwrap(
        await api.DELETE('/api/shelfaware/v1/items/{item_id}/seasons/{season}/episodes/{episode}/', {
          params: { path: { item_id: title.id, season, episode } },
        }),
      ),
    onSuccess: (saved, { season, episode }) => {
      patchTitles(client, saved.id, saved)
      refresh()
      notify(t(season ? 'episode.unmarked' : 'episode.specialUnmarked', { title: saved.title, season, episode }))
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

export function useEpisodeDate(anime = false) {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ id, end_date }: { title: Title; id: number; end_date: string | null }) =>
      check(
        anime
          ? await api.PATCH('/api/shelfaware/v1/anime-viewings/{viewing_id}/', {
              params: { path: { viewing_id: id } },
              body: { end_date },
            })
          : await api.PATCH('/api/shelfaware/v1/episodes/{episode_id}/', {
              params: { path: { episode_id: id } },
              body: { end_date },
            }),
      ),
    onSuccess: () => {
      refresh()
      notify(t('edit.saved'))
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

export function useDeleteEpisodeViewing(anime = false) {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ id }: { title: Title; id: number }) =>
      check(
        anime
          ? await api.DELETE('/api/shelfaware/v1/anime-viewings/{viewing_id}/', {
              params: { path: { viewing_id: id } },
            })
          : await api.DELETE('/api/shelfaware/v1/episodes/{episode_id}/', {
              params: { path: { episode_id: id } },
            }),
      ),
    onSuccess: () => {
      refresh()
      notify(t('edit.deleted'))
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

export function useDeleteEntry() {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ title, entry }: { title: Title; entry: number }) =>
      check(
        await api.DELETE('/api/shelfaware/v1/entries/{media_type}/{entry_id}/', {
          params: { path: { media_type: title.media_type, entry_id: entry } },
        }),
      ),
    onSuccess: () => {
      refresh()
      notify(t('edit.deleted'))
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

/** Tira o título da biblioteca, com tudo o que se registrou dele. */
export function useRemoveTitle() {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async (title: Title) =>
      check(await api.DELETE('/api/shelfaware/v1/items/{item_id}/', { params: { path: { item_id: title.id } } })),
    onSuccess: (_, title) => {
      refresh()
      notify(t('remove.done', { title: title.title }))
    },
    onError: (error, title) => failed(error, title.title),
  })
}

export function useEditEntry() {
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ title, entry, change }: { title: Title; entry: number; change: EntryChange }) =>
      check(
        await api.PATCH('/api/shelfaware/v1/entries/{media_type}/{entry_id}/', {
          params: { path: { media_type: title.media_type, entry_id: entry } },
          body: change,
        }),
      ),
    onSuccess: () => {
      refresh()
      notify(t('edit.saved'))
    },
    onError: (error, { title }) => {
      // A data recusada é explicada no próprio formulário.
      if (!(error instanceof HttpError && error.reason === 'end_before_start')) failed(error, title.title)
    },
  })
}

/** Começa uma nova vez de um título concluído. */
export function useWatchAgain() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  // Fora de um useMutation: o botão some quando a nova vez não está concluída.
  const undo = async (title: Title, entry: number) => {
    const { response } = await api.DELETE('/api/shelfaware/v1/entries/{media_type}/{entry_id}/', {
      params: { path: { media_type: title.media_type, entry_id: entry } },
    })
    if (response.status === 401 || response.status === 403) return endSession(client)
    notify(t(response.ok ? 'quick.undone' : 'quick.undoFailed', { title: title.title }))
    refresh()
  }

  return useMutation({
    mutationFn: async ({ title, date }: { title: Title; date?: string | null }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/viewings/', {
          params: { path: { item_id: title.id } },
          body: date === undefined ? undefined : { date },
        }),
      ),
    onSuccess: ({ title, entry_id }) => {
      patchTitles(client, title.id, title)
      refresh()
      notify(t(title.media_type === 'game' ? 'again.playing' : 'again.watched', { title: title.title }), {
        label: t('common.undo'),
        run: () => void undo(title, entry_id!),
      })
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

/** O que se marca na lista de um anime: um episódio da temporada ou um especial. */
export type AnimeMark = { title: Marked; number: number; special: number | null }

export function useWatchAnimeEpisode() {
  const { t } = useTranslation()
  return useRecorded(
    async ({ title, number, special, date }: AnimeMark & { date?: string | null }) => {
      // Sem data no corpo, vale o momento em que o servidor grava.
      const body = date === undefined ? undefined : { date }
      return unwrap(
        special === null
          ? await api.POST('/api/shelfaware/v1/items/{item_id}/episodes/{number}/', {
              params: { path: { item_id: title.id, number } },
              body,
            })
          : await api.POST('/api/shelfaware/v1/items/{item_id}/specials/{special}/', {
              params: { path: { item_id: title.id, special } },
              body,
            }),
      )
    },
    // A resposta traz o número, também o de um especial.
    (done) => t('episode.animeDone', { title: done.title.title, n: done.episode }),
  )
}

export function useUnwatchAnimeEpisode() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const failed = useFailure()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ title, number, special }: AnimeMark) =>
      unwrap(
        special === null
          ? await api.DELETE('/api/shelfaware/v1/items/{item_id}/episodes/{number}/', {
              params: { path: { item_id: title.id, number } },
            })
          : await api.DELETE('/api/shelfaware/v1/items/{item_id}/specials/{special}/', {
              params: { path: { item_id: title.id, special } },
            }),
      ),
    onSuccess: (saved, { number }) => {
      patchTitles(client, saved.id, saved)
      refresh()
      notify(t('episode.animeUnmarked', { title: saved.title, n: number }))
    },
    onError: (error, { title }) => failed(error, title.title),
  })
}

export function useWatchAnimeReleased() {
  const { t } = useTranslation()
  return useRecorded(
    async ({ title }: { title: Title }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/episodes/watch-released/', {
          params: { path: { item_id: title.id } },
        }),
      ),
    (done) => t('episode.allDone', { title: done.title.title, count: done.amount }),
  )
}
