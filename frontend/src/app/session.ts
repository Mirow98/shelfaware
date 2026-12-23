import { createContext, useContext } from 'react'
import { MutationCache, QueryCache, QueryClient, useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { components } from '../api/schema'

export type Me = components['schemas']['Me']

/** A sessão acabou no meio do uso: o app volta para o login. */
export class SessionExpired extends Error {}

/** O servidor respondeu, mas com um erro. */
export class HttpError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

/** Devolve o corpo da resposta, ou o erro que o app sabe tratar. */
export function unwrap<T>({ data, response }: { data?: T; response: Response }): T {
  if (response.status === 401 || response.status === 403) throw new SessionExpired()
  if (data === undefined) throw new HttpError(response.status)
  return data
}

/** Apaga da memória os dados da pessoa e mostra o login. */
export function endSession(client: QueryClient): void {
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' })
  client.setQueryData(['me'], null)
}

export function createQueryClient(): QueryClient {
  const onError = (error: Error) => {
    if (error instanceof SessionExpired) endSession(client)
  }
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  return client
}

export function useMeQuery() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const result = await api.GET('/api/shelfaware/v1/me/')
      if (result.response.status === 401 || result.response.status === 403) return null
      return unwrap<Me>(result)
    },
  })
}

export const MeContext = createContext<Me | null>(null)

/** Quem está logado. Só vale dentro do SessionGate. */
export function useMe(): Me {
  const me = useContext(MeContext)
  if (!me) throw new Error('useMe outside SessionGate')
  return me
}
