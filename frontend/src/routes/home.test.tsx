import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockServer, ME, renderApp } from '../test-app'

const title = (id: number, media_type: string, name: string) => ({
  id,
  media_type,
  title: name,
  image: null,
  status: 'Completed',
  score: null,
  progress: 0,
  finished_at: null,
  quick_action: null,
  source: 'tmdb',
  media_id: '7',
  yamtrack_url: `/details/${id}`,
  colors: null,
  favorite: false,
  tags: [],
})

const LIBRARIES: Record<string, unknown> = {
  all: { media_types: ['movie', 'game'], results: [title(1, 'movie', 'Um filme'), title(2, 'game', 'Um jogo')] },
  game: { media_types: ['movie', 'game'], results: [title(2, 'game', 'Um jogo')] },
}

function server(libraries = LIBRARIES) {
  return mockServer((path, _method, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    return [200, libraries[url.searchParams.get('media') ?? 'all']]
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1036)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('home shelf', () => {
  it('lists in its menu only the media that have titles', async () => {
    server()
    await renderApp('/')

    expect(await screen.findByRole('link', { name: 'Um filme' })).toBeInTheDocument()
    const menu = screen.getByRole('group', { name: 'Mídia na estante' })
    expect(menu).toHaveTextContent('TodasFilmesJogos')
  })

  it('switches only the shelf when its menu is used', async () => {
    const calls = server()
    await renderApp('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Jogos' }))

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Um filme' })).not.toBeInTheDocument())
    expect(calls).toContain('GET /api/shelfaware/v1/library/?media=game')
    expect(screen.getByRole('button', { name: /Todas as mídias/ })).toBeInTheDocument()
  })

  it('follows the media chosen at the top, without its own menu', async () => {
    localStorage.setItem('shelfaware.media', 'game')
    const calls = server()
    await renderApp('/')

    expect(await screen.findByRole('link', { name: 'Um jogo' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Mídia na estante' })).not.toBeInTheDocument()
    expect(calls).not.toContain('GET /api/shelfaware/v1/library/')
  })

  it('has no menu when there is only one media', async () => {
    server({ all: { media_types: ['movie'], results: [title(1, 'movie', 'Um filme')] } })
    await renderApp('/')

    await screen.findByRole('link', { name: 'Um filme' })
    expect(screen.queryByRole('group', { name: 'Mídia na estante' })).not.toBeInTheDocument()
  })
})
