import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockServer, ME, renderApp } from '../test-app'

const title = (id: number, media_type: string, name: string) => ({
  id,
  media_type,
  title: name,
  image: null,
  status: 'In progress',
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

const SHELVES: Record<string, ReturnType<typeof title>[]> = {
  all: [title(1, 'movie', 'Um filme'), title(2, 'game', 'Um jogo')],
  game: [title(2, 'game', 'Um jogo')],
  movie: [],
}

type Options = { types?: string[]; layoutFails?: boolean; shelfFails?: boolean }

function server({ types = ['movie', 'game'], layoutFails, shelfFails }: Options = {}) {
  return mockServer((path, _method, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/home/layout/')) {
      return layoutFails ? [500] : [200, { sections: ['continue', 'unknown'], media_types: types }]
    }
    if (shelfFails) return [500]
    const results = SHELVES[url.searchParams.get('media') ?? 'all']
    return [200, { results, total: results.length }]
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

const menu = () => screen.queryByRole('group', { name: 'Mídia na estante' })

describe('home', () => {
  it('shows each section with a menu of the media that have titles', async () => {
    server()
    await renderApp('/')

    expect(await screen.findByRole('link', { name: 'Um filme' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Continuar' })).toBeInTheDocument()
    expect(menu()).toHaveTextContent('TodasFilmesJogos')
  })

  it('switches only the shelf when its menu is used', async () => {
    const calls = server()
    await renderApp('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Jogos' }))

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Um filme' })).not.toBeInTheDocument())
    expect(calls).toContain('GET /api/shelfaware/v1/home/continue/?media=game')
    expect(screen.getByRole('button', { name: /Todas as mídias/ })).toBeInTheDocument()
  })

  it('follows the media chosen at the top, without its own menu', async () => {
    localStorage.setItem('shelfaware.media', 'game')
    const calls = server()
    await renderApp('/')

    expect(await screen.findByRole('link', { name: 'Um jogo' })).toBeInTheDocument()
    expect(menu()).not.toBeInTheDocument()
    expect(calls).not.toContain('GET /api/shelfaware/v1/home/continue/')
  })

  it('has no menu when there is only one media', async () => {
    server({ types: ['movie'] })
    await renderApp('/')

    await screen.findByRole('link', { name: 'Um filme' })
    expect(menu()).not.toBeInTheDocument()
  })

  it('says when a section has nothing', async () => {
    localStorage.setItem('shelfaware.media', 'movie')
    server()
    await renderApp('/')

    expect(await screen.findByText('Nada em andamento nem pausado.')).toBeInTheDocument()
  })

  it('lets a section that failed be tried again', async () => {
    const calls = server({ shelfFails: true })
    await renderApp('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))

    await waitFor(() => expect(calls.filter((call) => call.includes('/home/continue/'))).toHaveLength(2))
  })

  it('offers the online catalogue when the library is empty', async () => {
    const calls = server({ types: [] })
    await renderApp('/')

    expect(await screen.findByRole('link', { name: 'Buscar no catálogo online' })).toHaveAttribute(
      'href',
      expect.stringContaining('/app/biblioteca'),
    )
    expect(calls.some((call) => call.includes('/home/continue/'))).toBe(false)
  })

  it('says when the page itself cannot be loaded', async () => {
    server({ layoutFails: true })
    await renderApp('/')

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o Início.')
  })
})
