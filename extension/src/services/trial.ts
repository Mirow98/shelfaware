// Um serviço inventado, para provar o caminho até o servidor antes da Netflix
// (spec 0009). Tem nome próprio: confirmar o teste não conta como a primeira
// importação da Netflix.
import type { Service } from './types'

const SERIES = { title: 'Série de teste do Shelfaware', external_series_id: 'teste-serie' } as const

/** O dia no fuso de quem usa: no mesmo dia, o teste repetido não entra duas vezes. */
function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export const trial: Service = {
  id: 'trial',
  name: 'Teste',
  // Só quando alguém pede: dados inventados não aparecem sozinhos.
  automatic: false,
  check: async () => ({ profile: 'teste' }),
  history: async () => {
    const watched_at = today()
    return {
      language: 'pt-BR',
      viewings: [
        { kind: 'movie', title: 'Filme de teste do Shelfaware', external_id: 'teste-filme', watched_at },
        { ...SERIES, kind: 'episode', external_id: 'teste-1', season: 1, episode: 1, watched_at },
        { ...SERIES, kind: 'episode', external_id: 'teste-2', season: 1, episode: 2, watched_at },
      ],
    }
  },
}
