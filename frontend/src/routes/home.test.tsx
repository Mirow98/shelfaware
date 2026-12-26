import { screen, waitFor, within } from '@testing-library/react'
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
  added_at: '2026-12-01T12:00:00Z',
  quick_action: null,
  source: 'tmdb',
  media_id: '7',
  yamtrack_url: `/details/${id}`,
  colors: null,
  favorite: false,
  tags: [],
  played_on: [],
  next: { state: 'unknown', season: null as number | null, number: null as number | null, ratio: null as number | null },
})

const SHELVES: Record<string, ReturnType<typeof title>[]> = {
  all: [title(1, 'movie', 'Um filme'), title(2, 'game', 'Um jogo')],
  game: [title(2, 'game', 'Um jogo')],
  anime: [],
}

const layoutOf = (ids: string[], media_types: string[]) => ({
  sections: ids.map((id) => ({ id, name: null })),
  available: [],
  media_types,
})

type Options = { types?: string[]; layoutFails?: boolean; shelfFails?: boolean }

function server({ types = ['movie', 'game'], layoutFails, shelfFails }: Options = {}) {
  return mockServer((path, _method, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/home/layout/')) {
      return layoutFails ? [500] : [200, layoutOf(['continue', 'unknown'], types)]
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

const step = (state: string, rest: Partial<ReturnType<typeof title>['next']> = {}) => ({
  ...title(0, 'tv', '').next,
  state,
  ...rest,
})

/** Uma estante com os títulos dados; `reply` pode olhar o que foi pedido. */
function shelfOf(reply: (url: URL) => { results: unknown[]; total: number }) {
  return mockServer((path, method, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/home/layout/')) return [200, layoutOf(['continue'], ['movie', 'tv', 'game'])]
    // O painel do "⋯" lê as listas e as tags.
    if (path.endsWith('/lists/') || path.endsWith('/tags/')) return [200, { results: [] }]
    if (method === 'POST') {
      return [200, { title: title(1, 'tv', 'Uma série'), undo: 'x', season: 2, episode: 4 }]
    }
    return [200, reply(url)]
  })
}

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
    localStorage.setItem('shelfaware.media', 'anime')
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

  it('says what comes next on each card, with a bar when it can measure', async () => {
    const results = [
      { ...title(1, 'tv', 'Série'), next: step('next', { season: 2, number: 4, ratio: 0.5 }) },
      { ...title(2, 'anime', 'Anime'), next: step('next', { number: 9, ratio: 0.25 }) },
      { ...title(3, 'tv', 'Em dia'), next: step('up_to_date', { ratio: 1 }) },
      { ...title(4, 'game', 'Jogo'), status: 'Paused', progress: 840 },
      { ...title(5, 'tv', 'Sem calendário'), next: step('unknown', { season: 2, number: 3 }) },
      { ...title(6, 'game', 'Longo'), progress: 300, next: step('time_left', { number: 1080, ratio: 0.22 }) },
    ]
    shelfOf(() => ({ results, total: 6 }))
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1600)
    await renderApp('/')

    const card = async (name: string) => (await screen.findByRole('link', { name })).closest('article')!
    expect(await card('Série')).toHaveTextContent('T2 E4 a seguir')
    expect(within(await card('Série')).getByRole('img', { name: '50% feito' })).toBeInTheDocument()
    expect(await card('Anime')).toHaveTextContent('E9 a seguir')
    expect(await card('Em dia')).toHaveTextContent('Em dia')
    expect(await card('Jogo')).toHaveTextContent('Pausado · 14 h jogadas')
    expect(within(await card('Jogo')).queryByRole('img')).not.toBeInTheDocument()
    expect(await card('Sem calendário')).toHaveTextContent('T2 E3 visto')
    expect(await card('Longo')).toHaveTextContent('faltam 18 h')
    expect(screen.queryByRole('link', { name: /Ver todos/ })).not.toBeInTheDocument()
  })

  it('asks for the same titles in the same places after recording one', async () => {
    const calls = shelfOf(() => ({
      results: [{ ...title(1, 'tv', 'Uma série'), quick_action: 'episode' }],
      total: 1,
    }))
    await renderApp('/')

    await userEvent.click(await screen.findByRole('button', { name: 'Mais ações: Uma série' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Próximo episódio' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))

    await waitFor(() => expect(calls).toContain('GET /api/shelfaware/v1/home/continue/?keep=1'))
    expect(calls.filter((call) => call.includes('/home/continue/'))[0]).toBe('GET /api/shelfaware/v1/home/continue/')
  })

  it('calls it the queue for films', async () => {
    localStorage.setItem('shelfaware.media', 'movie')
    shelfOf(() => ({ results: [], total: 0 }))
    await renderApp('/')

    expect(await screen.findByText('Nenhum filme em Quero assistir.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Quero assistir' })).toBeInTheDocument()
  })

  it('leads to the library when there are more than the shelf holds', async () => {
    shelfOf(() => ({ results: [title(1, 'game', 'Um jogo')], total: 241 }))
    await renderApp('/')

    expect(await screen.findByRole('link', { name: 'Ver todos (241)' })).toHaveAttribute(
      'href',
      expect.stringContaining('/app/biblioteca?status='),
    )
  })
})
