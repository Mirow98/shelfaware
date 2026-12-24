// Monta o app inteiro num endereço, com um servidor de mentira.
import { render } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { vi } from 'vitest'
import { createQueryClient } from './app/session'
import i18n from './i18n'
import { createAppRouter } from './router'

type Reply = [status: number, body?: unknown]
export type Server = (path: string, method: string, url: URL, body: string) => Reply

export const ME = {
  id: 1,
  username: 'ana',
  media_types: ['tv', 'movie', 'anime', 'game'],
  last_search_type: 'tv',
  track_time: true,
}

export function mockServer(server: Server) {
  const calls: string[] = []
  document.cookie = 'csrftoken=test'
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const request = typeof input === 'string' ? undefined : input
      const url = new URL(request?.url ?? (input as string), window.location.origin)
      const method = init?.method ?? request?.method ?? 'GET'
      calls.push(`${method} ${url.pathname}${url.search}`)
      const sent = request ? await request.clone().text() : String(init?.body ?? '')
      const [status, body = {}] = server(url.pathname, method, url, sent)
      const answer = status === 204 ? null : JSON.stringify(body)
      return new Response(answer, { status, headers: { 'Content-Type': 'application/json' } })
    }),
  )
  return calls
}

export async function renderApp(path: string) {
  await i18n.changeLanguage('pt-BR')
  const client = createQueryClient()
  const history = createMemoryHistory({ initialEntries: [path] })
  const router = createAppRouter(history)
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { ...view, client, history }
}
