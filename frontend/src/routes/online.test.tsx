import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ME, mockServer, renderApp } from '../test-app'

const result = (id: string, title: string, status: string | null = null) => ({
  media_type: 'tv',
  source: 'tmdb',
  media_id: id,
  title,
  image: null,
  item_id: status ? 1 : null,
  status,
  yamtrack_url: `/details/tmdb/tv/${id}/x`,
})

const added = {
  id: 9,
  media_type: 'tv',
  title: 'Dark',
  image: null,
  status: 'Planning',
  score: null,
  progress: 0,
  finished_at: null,
  added_at: '2026-12-01T12:00:00Z',
  quick_action: 'episode',
  source: 'tmdb',
  media_id: '7',
  yamtrack_url: '/details/9',
  colors: null,
  favorite: false,
  tags: [],
  played_on: [],
}

function server({ fail = false, movie = false } = {}) {
  const sent: unknown[] = []
  const calls = mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/tags/')) return [200, { results: [] }]
    if (path.endsWith('/search/')) {
      if (fail) return [503, { detail: 'provider_unavailable', provider: 'The Movie Database' }]
      const results = [result('1', 'Dark'), result('2', 'Severance', 'Completed')]
      return [200, { page: 1, total_pages: 1, results: movie ? results.map((one) => ({ ...one, media_type: 'movie' })) : results }]
    }
    if (method === 'POST') {
      sent.push(JSON.parse(body))
      return [201, { title: added, entry_id: 5 }]
    }
    if (method === 'DELETE') return [200, {}]
    return [200, { results: [], total: 0, library_total: 3, next_offset: null, media_types: ['tv'] }]
  })
  return { calls, sent }
}

const searches = (calls: string[]) => calls.filter((call) => call.includes('/search/'))
const box = () => screen.getByRole('searchbox')

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1152)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('online catalogue', () => {
  it('searches only when the text is sent', async () => {
    const { calls } = server()
    await renderApp('/biblioteca')
    await userEvent.click(await screen.findByRole('button', { name: 'Catálogo online' }))

    await userEvent.type(box(), 'dark')
    // Passado o tempo da digitação, nada foi ao provedor.
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(searches(calls)).toEqual([])

    await userEvent.keyboard('{Enter}')

    expect(await screen.findByRole('link', { name: 'Dark' })).toBeInTheDocument()
    // Com "Todas" no topo, vale o último tipo buscado.
    expect(searches(calls)).toEqual(['GET /api/shelfaware/v1/search/?media=tv&q=dark&page=1'])
    expect(screen.getByRole('button', { name: 'Séries' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says what is already in the library', async () => {
    server()
    await renderApp('/biblioteca?online=true&q=dark')

    expect(await screen.findByRole('link', { name: 'Severance' })).toBeInTheDocument()
    expect(screen.getByText('Na biblioteca:')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adicionar: Severance' })).not.toBeInTheDocument()
  })

  it('adds with a status and undoes', async () => {
    const { calls, sent } = server()
    await renderApp('/biblioteca?online=true&q=dark')

    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar: Dark' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Quero assistir' }))

    expect(await screen.findByText('Dark adicionado: Quero assistir.')).toBeInTheDocument()
    expect(sent).toEqual([{ media_type: 'tv', source: 'tmdb', media_id: '1', status: 'Planning' }])
    expect(screen.queryByRole('button', { name: 'Adicionar: Dark' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))

    expect(await screen.findByRole('button', { name: 'Adicionar: Dark' })).toBeInTheDocument()
    expect(calls).toContain('DELETE /api/shelfaware/v1/entries/tv/5/')
  })

  it('asks before adding a series as completed', async () => {
    const { sent } = server()
    await renderApp('/biblioteca?online=true&q=dark')
    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar: Dark' }))

    await userEvent.click(screen.getByRole('menuitem', { name: 'Concluído' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como concluída' }))

    await waitFor(() => expect(sent).toHaveLength(1))
  })

  it('asks when, on adding a movie as completed', async () => {
    const { sent } = server({ movie: true })
    await renderApp('/biblioteca?online=true&q=dark')
    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar: Dark' }))

    await userEvent.click(screen.getByRole('menuitem', { name: 'Concluído' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

    await waitFor(() =>
      expect(sent).toEqual([{ media_type: 'movie', source: 'tmdb', media_id: '1', status: 'Completed', date: null }]),
    )
  })

  it('names the provider that failed and offers to try again', async () => {
    const { calls } = server({ fail: true })
    await renderApp('/biblioteca?online=true&q=dark')

    expect(await screen.findByText('The Movie Database não respondeu.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    await waitFor(() => expect(searches(calls)).toHaveLength(2))
  })

  it('is offered when nothing in the library matches the text', async () => {
    server()
    await renderApp('/biblioteca?q=dark')

    await userEvent.click(await screen.findByRole('button', { name: 'Buscar no catálogo online' }))

    expect(await screen.findByRole('link', { name: 'Dark' })).toBeInTheDocument()
    expect(box()).toHaveValue('dark')
  })
})
