// Um serviço de mentira, para testar o que vale para qualquer um.
import type { Viewing } from '../src/api'
import type { Service, Session } from '../src/services/types'

export const SESSION: Session = { profile: 'resumo-do-perfil', name: 'Perfil Um', language: 'pt-BR', guid: 'GUID-1' }

export const viewing = (number: number): Viewing => ({
  kind: 'movie',
  title: `Filme inventado ${number}`,
  external_id: String(number),
  watched_at: '2026-12-22T20:00:00.000Z',
})

export function fakeService(patch: Partial<Service> = {}): Service {
  return {
    id: 'exemplo',
    name: 'Exemplo',
    origin: 'https://exemplo.test/*',
    loginUrl: 'https://exemplo.test/login',
    signedIn: (url) => url.startsWith('https://exemplo.test/') && !url.includes('/login'),
    check: async () => SESSION,
    history: () => chunks([viewing(1), viewing(2), viewing(3)]),
    ...patch,
  }
}

export async function* chunks(...each: Viewing[][]) {
  yield* each
}
