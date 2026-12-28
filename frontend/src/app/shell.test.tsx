import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ME, mockServer, renderApp } from '../test-app'

function loggedIn(me = ME) {
  const state = { loggedIn: true }
  return mockServer((path, method) => {
    if (path === '/api/shelfaware/v1/me/') return state.loggedIn ? [200, me] : [403]
    if (path === '/_allauth/browser/v1/auth/session' && method === 'DELETE') {
      state.loggedIn = false
      return [401]
    }
    return [200, { results: [], media_types: [] }]
  })
}

const mediaButton = () => screen.getByRole('button', { name: /^Mídia:/ })

describe('shell', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('links an unfinished section to its Yamtrack screen', async () => {
    loggedIn()
    await renderApp('/app/cadastrar')
    expect(await screen.findByRole('heading', { name: 'Cadastrar título' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir no Yamtrack' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/create$/),
    )
  })

  it.each(['/app/recomendacoes', '/app/em-alta'])('opens Descobrir at the old address %s', async (path) => {
    loggedIn()
    const { history } = await renderApp(path)
    expect(await screen.findByRole('heading', { name: 'Descobrir' })).toBeInTheDocument()
    expect(history.location.pathname).toBe('/app/descobrir')
  })

  it('lists only enabled media and remembers the choice', async () => {
    const calls = loggedIn({ ...ME, media_types: ['movie', 'game'] })
    const user = userEvent.setup()
    const first = await renderApp('/app/')
    await user.click(await screen.findByRole('button', { name: /^Mídia:/ }))
    const items = screen.getAllByRole('menuitemradio').map((item) => item.textContent)
    expect(items).toEqual(['Todas as mídias', 'Filmes', 'Jogos'])
    await user.click(screen.getByRole('menuitemradio', { name: 'Jogos' }))
    expect(mediaButton()).toHaveTextContent('Jogos')

    first.unmount()
    await renderApp('/app/biblioteca')
    await screen.findByRole('searchbox')
    expect(mediaButton()).toHaveTextContent('Jogos')
    expect(calls.some((call) => call.includes('/library/?media=game&sort=touched'))).toBe(true)
  })

  it('collapses the sidebar, keeping names, and remembers it', async () => {
    loggedIn()
    const user = userEvent.setup()
    const first = await renderApp('/app/')
    await user.click(await screen.findByRole('button', { name: 'Recolher menu' }))
    const [sidebar] = screen.getAllByRole('navigation', { name: 'Menu principal' })
    expect(within(sidebar).getByRole('link', { name: 'Listas' })).toBeInTheDocument()

    first.unmount()
    await renderApp('/app/')
    expect(await screen.findByRole('button', { name: 'Expandir menu' })).toBeInTheDocument()
  })

  it('switches language from the profile menu', async () => {
    loggedIn()
    const user = userEvent.setup()
    await renderApp('/app/')
    await user.click(await screen.findByRole('button', { name: 'Menu do perfil' }))
    await user.click(screen.getByRole('menuitemradio', { name: 'English' }))
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()
  })

  it('logs out', async () => {
    const calls = loggedIn()
    const user = userEvent.setup()
    await renderApp('/app/listas')
    await user.click(await screen.findByRole('button', { name: 'Menu do perfil' }))
    await user.click(screen.getByRole('menuitem', { name: 'Sair' }))
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(calls).toContain('DELETE /_allauth/browser/v1/auth/session')
  })
})

describe('menu', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('counts on Sincronização what waits for an answer', async () => {
    mockServer((path) => {
      if (path === '/api/shelfaware/v1/me/') return [200, ME]
      if (path === '/api/shelfaware/v1/sync/pending/') return [200, { count: 2 }]
      return [200, { results: [], media_types: [] }]
    })
    await renderApp('/app/cadastrar')

    const links = await screen.findAllByRole('link', { name: /Sincronização.*2 para revisar/ })

    expect(links).toHaveLength(1)
  })
})
