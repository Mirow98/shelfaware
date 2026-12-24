// Calendário: o mês pedido ao servidor, a marcação de um lançamento e o pedido
// de atualização das datas.
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { mediaQuery } from './home'
import { useNotify } from './notify'
import { useAskWhen } from '../components/title/useAskWhen'
import { useAnimeProgress, useWatchEpisode } from './recording'
import { SessionExpired, unwrap } from './session'

export type Calendar = components['schemas']['Calendar']
export type CalendarDay = components['schemas']['CalendarDay']
export type CalendarDone = components['schemas']['CalendarDone']
export type CalendarRelease = components['schemas']['CalendarRelease']
export type CalendarTitle = components['schemas']['CalendarTitle']

/** Um mês ("2026-12"; nulo é o corrente), dia a dia. */
export function useCalendar(month: string | null, media: string) {
  return useQuery({
    queryKey: ['calendar', month, media],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/calendar/', {
          params: { query: { ...mediaQuery(media), ...(month && { month }) } },
        }),
      ),
    // Ao trocar de mês ou de mídia o quadro não esvazia.
    placeholderData: keepPreviousData,
  })
}

/** Grava como visto o episódio de um lançamento, como na página do título. */
export function useMarkRelease() {
  const series = useWatchEpisode()
  const anime = useAnimeProgress()
  const { ask, dialog } = useAskWhen()
  const { t } = useTranslation()

  return {
    dialog,
    pending: series.isPending || anime.isPending,
    mark: (title: CalendarTitle, { season, number, status }: CalendarRelease) => {
      // O servidor só deixa marcar o que tem número e um título na biblioteca.
      const marked = { id: title.id, title: title.title, status: status! }
      const isAnime = title.media_type === 'anime'
      ask({
        heading: title.title,
        question: isAnime
          ? t('when.number', { n: number })
          : t('when.episode', { code: t('title.code', { season, episode: number }) }),
        run: (date) =>
          isAnime
            ? anime.mutate({ title: marked, to: number!, date })
            : series.mutate({ title: marked, season: season!, episode: number!, date }),
      })
    },
  }
}

/** Pede ao Yamtrack que busque de novo as datas; ele o faz em segundo plano. */
export function useReleaseRefresh() {
  const notify = useNotify()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async () => {
      unwrap(await api.POST('/api/shelfaware/v1/calendar/refresh/'))
    },
    onSuccess: () => notify(t('calendar.refreshAsked')),
    onError: (error) => {
      if (!(error instanceof SessionExpired)) notify(t('calendar.refreshFailed'))
    },
  })
}
