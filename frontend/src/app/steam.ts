// A conta Steam da pessoa, ligada com a chave dela (spec 0015).
import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { HttpError, SessionExpired, unwrap } from './session'
import { useTranslation } from 'react-i18next'

type Schemas = components['schemas']
export type SteamAccount = Schemas['SteamAccount']
export type SteamRefusal = Schemas['SteamRefusalEnum']

const KEY = ['steam']
const PATH = '/api/shelfaware/v1/sync/steam/'

/** O motivo de a Steam, ou o servidor, não ter aceitado a conexão. */
export class Refused extends Error {
  readonly reason: SteamRefusal

  constructor(reason: SteamRefusal) {
    super(reason)
    this.reason = reason
  }
}

export function useSteam() {
  const refresh = useRefreshLibrary()
  const query = useQuery({
    queryKey: KEY,
    queryFn: async () => unwrap(await api.GET(PATH)),
    refetchInterval: (query) => (query.state.data?.account?.working ? 3_000 : false),
  })
  // A atualização terminou: a biblioteca mudou junto.
  const working = query.data?.account?.working
  const before = useRef(working)
  useEffect(() => {
    const was = before.current
    before.current = working
    if (was && !working) refresh()
  })
  return query
}

export function useConnectSteam() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (body: Schemas['SteamConnect']) => {
      const result = await api.PUT(PATH, { body })
      if (result.response.status === 400 && result.error) throw new Refused(result.error.reason)
      return unwrap(result)
    },
    // A chave não fica guardada na memória depois de enviada.
    gcTime: 0,
    onSuccess: (card) => client.setQueryData(KEY, card),
  })
}

function useFailed() {
  const notify = useNotify()
  const { t } = useTranslation()
  return (error: Error) => {
    if (!(error instanceof SessionExpired)) notify(t('sync.failed.other'))
  }
}

export function useUpdateSteam() {
  const client = useQueryClient()
  const onError = useFailed()
  return useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/shelfaware/v1/sync/steam/update/')),
    onSuccess: (card) => client.setQueryData(KEY, card),
    onError,
  })
}

/** Os jogos que a lista de desejos trouxe, quando ela veio vazia. */
export function useRemoveWished() {
  const client = useQueryClient()
  const refresh = useRefreshLibrary()
  const onError = useFailed()
  return useMutation({
    mutationFn: async () => unwrap(await api.DELETE('/api/shelfaware/v1/sync/steam/wishlist/')),
    onSuccess: (card) => {
      client.setQueryData(KEY, card)
      refresh()
    },
    onError,
  })
}

export function useDisconnectSteam() {
  const client = useQueryClient()
  const refresh = useRefreshLibrary()
  const onError = useFailed()
  return useMutation({
    mutationFn: async () => {
      const { response } = await api.DELETE(PATH)
      if (response.status === 401 || response.status === 403) throw new SessionExpired()
      if (!response.ok) throw new HttpError(response.status)
    },
    onError,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: KEY })
      refresh()
    },
  })
}
