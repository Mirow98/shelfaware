// Quanto a Sincronização espera do usuário, para o número no menu.
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { unwrap } from './session'

// A extensão manda o histórico com a tela aberta ou não: pergunta de vez em quando.
const EVERY = 60_000

export function useSyncPending() {
  const { data } = useQuery({
    // Dentro de 'sync', toda resposta na tela de Sincronização atualiza o número.
    queryKey: ['sync', 'pending'],
    queryFn: async () => unwrap(await api.GET('/api/shelfaware/v1/sync/pending/')),
    refetchInterval: EVERY,
    refetchOnWindowFocus: true,
  })
  return data?.count ?? 0
}
