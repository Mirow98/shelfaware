// Dashboard: os números do período, os títulos de uma nota e a situação da
// biblioteca. Cada leitura carrega e falha sozinha.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { Period } from '../routes/dashboard-search'
import { mediaQuery } from './home'
import { unwrap } from './session'

export type Dashboard = components['schemas']['Dashboard']
export type ScoredTitle = components['schemas']['ScoredTitle']
export type LibraryStatus = components['schemas']['LibraryStatus']

/** Sem período é o ano corrente, que o servidor sabe qual é. */
const periodQuery = (period: Period | undefined) =>
  period === undefined ? {} : { period: period === 'tudo' ? 'all' : String(period) }

export function useDashboard(period: Period | undefined, media: string) {
  return useQuery({
    queryKey: ['dashboard', 'numbers', period ?? null, media],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/dashboard/', {
          params: { query: { ...mediaQuery(media), ...periodQuery(period) } },
        }),
      ),
    // Ao trocar de período ou de mídia a tela não esvazia.
    placeholderData: keepPreviousData,
  })
}

/** Os títulos de uma nota; só se pede quando a barra é pressionada. */
export function useScoreTitles(period: Period | undefined, media: string, score: number | null) {
  return useQuery({
    queryKey: ['dashboard', 'scores', period ?? null, media, score],
    queryFn: async () =>
      unwrap(
        await api.GET('/api/shelfaware/v1/dashboard/scores/', {
          params: { query: { ...mediaQuery(media), ...periodQuery(period), score: score! } },
        }),
      ),
    enabled: score !== null,
  })
}

export function useLibraryStatus(media: string) {
  return useQuery({
    queryKey: ['dashboard', 'library', media],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/dashboard/library/', { params: { query: mediaQuery(media) } })),
    placeholderData: keepPreviousData,
  })
}
