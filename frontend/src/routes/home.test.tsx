import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Home } from './home'

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Home />
    </QueryClientProvider>,
  )
}

function mockMe(status: number, body: unknown = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })),
  )
}

describe('Home', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the login form when nobody is logged in', async () => {
    mockMe(403, { detail: 'not authenticated' })
    renderHome()
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('greets the logged user', async () => {
    mockMe(200, { id: 1, username: 'ana' })
    renderHome()
    expect(await screen.findByText('ana')).toBeInTheDocument()
  })
})
