import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ME, mockServer, renderApp } from '../test-app'
import { parseLibrarySearch } from './library-search'

const title = (id: number, name: string) => ({
  id,
  media_type: 'movie',
  title: name,
  image: null,
  status: 'Completed',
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
})

/** Uma biblioteca de três filmes, com páginas de dois. */
function server() {
  return mockServer((path, _method, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/tags/')) return [200, { results: ['rever'] }]
    const all = [title(1, 'Alien'), title(2, 'Brazil'), title(3, 'Casablanca')]
    const q = url.searchParams.get('q')?.toLowerCase() ?? ''
    const found = all.filter((entry) => entry.title.toLowerCase().includes(q))
    const offset = Number(url.searchParams.get('offset') ?? 0)
    return [
      200,
      {
        results: found.slice(offset, offset + 2),
        total: found.length,
        library_total: all.length,
        next_offset: offset + 2 < found.length ? offset + 2 : null,
        media_types: ['movie'],
      },
    ]
  })
}

const covers = () => screen.queryAllByRole('link', { name: /Alien|Brazil|Casablanca/ })

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1152)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('library screen', () => {
  it('shows the count and loads more on request', async () => {
    server()
    await renderApp('/biblioteca')

    expect(await screen.findByText('3 títulos')).toBeInTheDocument()
    expect(covers()).toHaveLength(2)

    await userEvent.click(screen.getByRole('button', { name: 'Carregar mais' }))

    await waitFor(() => expect(covers()).toHaveLength(3))
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument()
  })

  it('shows an average where no score was given, and says it is one', async () => {
    mockServer((path) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/tags/')) return [200, { results: [] }]
      const rated = { ...title(1, 'Alien'), average: { score: 8.4, count: 9, of: 'episodes' } }
      return [200, { results: [rated], total: 1, library_total: 1, next_offset: null, media_types: ['movie'] }]
    })
    await renderApp('/biblioteca')

    expect(await screen.findByText('Média 8,4')).toBeInTheDocument()
    expect(screen.queryByText(/^Nota 8/)).not.toBeInTheDocument()
  })

  it('searches after typing and keeps the text in the address', async () => {
    const calls = server()
    const { history } = await renderApp('/biblioteca')
    await screen.findByText('3 títulos')

    await userEvent.type(screen.getByRole('searchbox'), 'bra')

    expect(await screen.findByText('1 de 3 títulos')).toBeInTheDocument()
    expect(history.location.search).toContain('q=bra')
    // Uma busca quando a digitação para, não uma por letra.
    expect(calls.filter((call) => call.includes('q=b'))).toHaveLength(1)
  })

  it('sends the chosen filters and counts them', async () => {
    const calls = server()
    await renderApp('/biblioteca')
    await userEvent.click(await screen.findByRole('button', { name: 'Filtros' }))

    await userEvent.click(screen.getByRole('button', { name: 'Desejado' }))
    await userEvent.click(screen.getByRole('button', { name: '7 ou mais' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Escolher tags' }))
    await userEvent.click(await screen.findByRole('option', { name: 'rever' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Tirar rever' })).toBeInTheDocument()

    const filters = screen.getByRole('button', { name: /Filtros/ })
    expect(within(filters).getByText('3')).toBeInTheDocument()
    await waitFor(() => expect(calls.at(-1)).toContain('tag=rever'))
    expect(calls.at(-1)).toContain('status=Planning')
    expect(calls.at(-1)).toContain('min_score=7')
  })

  it('opens with the filters written in the address', async () => {
    const calls = server()
    await renderApp('/biblioteca?q=alien&sort=title')

    expect(await screen.findByText('1 de 3 títulos')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('alien')
    expect(calls.some((call) => call.includes('sort=title') && call.includes('q=alien'))).toBe(true)
  })

  it('offers to clear the filters when nothing matches', async () => {
    server()
    await renderApp('/biblioteca?q=zzz')

    expect(await screen.findByText('Nenhum título com esses filtros.')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Limpar filtros' })[0])

    expect(await screen.findByText('3 títulos')).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('follows the address when the menu link drops the filters', async () => {
    server()
    const { history } = await renderApp('/biblioteca?q=alien')
    await screen.findByText('1 de 3 títulos')

    await userEvent.click(screen.getAllByRole('link', { name: 'Biblioteca' })[0])

    expect(await screen.findByText('3 títulos')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''))
    // Passado o tempo da digitação, o texto antigo não volta para o endereço.
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(history.location.search).not.toContain('alien')
  })

  it('is where the search button leads, with the field focused', async () => {
    server()
    const { history } = await renderApp('/buscar')

    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveFocus())
    expect(history.location.pathname).toBe('/app/biblioteca')
  })
})

describe('sorting out the queue', () => {
  const QUEUE = '/biblioteca?status=%5B%22Planning%22%5D'

  function queue(count: number) {
    const sent: [string, unknown][] = []
    mockServer((path, method, _url, body) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/tags/')) return [200, { results: [] }]
      if (method === 'POST') sent.push([path, body ? JSON.parse(body) : null])
      if (path.endsWith('/queue/tidy/undo/')) return [200, { restored: 2 }]
      if (path.endsWith('/queue/tidy/')) return [200, method === 'POST' ? { items: [4, 5] } : { count }]
      return [200, { results: [], total: 0, library_total: 0, next_offset: null, media_types: ['game'] }]
    })
    return sent
  }

  it('says how many games would move, moves them and brings them back', async () => {
    const sent = queue(2)
    await renderApp(QUEUE)

    await userEvent.click(await screen.findByRole('button', { name: 'Separar os nunca jogados' }))
    const dialog = await screen.findByRole('dialog', { name: 'Separar os nunca jogados' })
    expect(dialog).toHaveTextContent('2 jogos importados da Steam e nunca jogados estão em Quero jogar')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mover 2 jogos' }))
    expect(await screen.findByText('2 jogos foram para Adquirido.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))

    expect(await screen.findByText('2 jogos voltaram para Quero jogar.')).toBeInTheDocument()
    expect(sent).toEqual([
      ['/api/shelfaware/v1/queue/tidy/', null],
      ['/api/shelfaware/v1/queue/tidy/undo/', { items: [4, 5] }],
    ])
  })

  it('offers nothing with no game to move', async () => {
    queue(0)
    await renderApp(QUEUE)

    expect(await screen.findByText(/0 de 0|0 títulos/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Separar os nunca jogados' })).not.toBeInTheDocument()
  })
})

describe('genre, year and platform', () => {
  const FACETS = {
    genres: ['Puzzle', 'Science Fiction', 'Sci-Fi', 'Action'],
    platforms: ['PC', 'Switch'],
    played_on: [],
    first_year: 1979,
    last_year: 2026,
  }

  function filtered(facets = FACETS) {
    return mockServer((path) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/tags/')) return [200, { results: [] }]
      if (path.endsWith('/library/facets/')) return [200, facets]
      return [200, { results: [], total: 0, library_total: 3, next_offset: null, media_types: ['movie', 'game'] }]
    })
  }

  const open = async () => userEvent.click(await screen.findByRole('button', { name: /Filtros/ }))
  const asked = (calls: string[]) => calls.filter((call) => call.includes('/library/?')).at(-1) ?? ''

  it('offers the genres once under their translated name and asks for every name of it', async () => {
    const calls = filtered({ ...FACETS, genres: ['Action', 'Action & Adventure', 'Sports', 'Sport'] })
    await renderApp('/biblioteca')
    await open()

    await userEvent.click(await screen.findByRole('button', { name: 'Escolher gêneros' }))
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['Ação', 'Ação e aventura', 'Esporte'])
    await userEvent.click(screen.getByRole('option', { name: 'Esporte' }))

    await waitFor(() => expect(asked(calls)).toContain('genre=Sports'))
    expect(asked(calls)).toContain('genre=Sport&')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Tirar Esporte' }))
    await waitFor(() => expect(asked(calls)).not.toContain('genre='))
  })

  it('asks for the years only once they are whole', async () => {
    const calls = filtered()
    await renderApp('/biblioteca')
    await open()

    const from = await screen.findByRole('spinbutton', { name: 'Lançado a partir de' })
    await userEvent.type(from, '199')
    expect(asked(calls)).not.toContain('year_from')
    await userEvent.type(from, '0')
    await waitFor(() => expect(asked(calls)).toContain('year_from=1990'))

    // O "+" do campo vazio começa no último ano que há na biblioteca.
    await userEvent.click(screen.getByRole('button', { name: 'Aumentar: Lançado até' }))
    await waitFor(() => expect(asked(calls)).toContain('year_to=2026'))
    const button = screen.getByRole('button', { name: /Filtros/ })
    expect(within(button).getByText('1')).toBeInTheDocument()

    await userEvent.click(screen.getAllByRole('button', { name: 'Limpar filtros' })[0])
    await waitFor(() => expect(from).toHaveValue(null))
    expect(asked(calls)).not.toContain('year_')
  })

  it('offers platforms, and played on only when something was marked', async () => {
    const calls = filtered()
    await renderApp('/biblioteca')
    await open()

    await userEvent.click(await screen.findByRole('button', { name: 'Escolher plataformas' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Switch' }))

    await waitFor(() => expect(asked(calls)).toContain('platform=Switch'))
    expect(screen.queryByRole('group', { name: 'Joguei em' })).not.toBeInTheDocument()
  })

  it('keeps a chosen platform in sight under another media, to take it off', async () => {
    localStorage.setItem('shelfaware.media', 'movie')
    filtered({ ...FACETS, platforms: [] })
    await renderApp('/biblioteca?platforms=%5B%22Switch%22%5D')
    await open()

    expect(await screen.findByRole('button', { name: 'Tirar Switch' })).toBeInTheDocument()
  })
})

describe('who made it', () => {
  const FACETS = {
    genres: [],
    studios: ['Bones', 'Wit Studio'],
    developers: ['Nova'],
    publishers: [],
    platforms: [],
    played_on: [],
    first_year: null,
    last_year: null,
  }

  function filtered(facets = FACETS) {
    return mockServer((path) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/tags/')) return [200, { results: [] }]
      if (path.endsWith('/library/facets/')) return [200, facets]
      return [200, { results: [], total: 0, library_total: 3, next_offset: null, media_types: ['movie', 'game'] }]
    })
  }

  const open = async () => userEvent.click(await screen.findByRole('button', { name: /Filtros/ }))
  const asked = (calls: string[]) => calls.filter((call) => call.includes('/library/?')).at(-1) ?? ''

  it('offers only the kinds that have a name, and counts and clears them', async () => {
    const calls = filtered()
    await renderApp('/biblioteca')
    await open()

    await userEvent.click(await screen.findByRole('button', { name: 'Escolher estúdios' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Bones' }))
    await waitFor(() => expect(asked(calls)).toContain('studio=Bones'))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Escolher desenvolvedoras' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Nova' }))
    await waitFor(() => expect(asked(calls)).toContain('developer=Nova'))
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('group', { name: 'Publicadora' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Filtros/ })).getByText('2')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Limpar filtros' })[0])
    await waitFor(() => expect(asked(calls)).not.toContain('studio='))
    expect(asked(calls)).not.toContain('developer=')
  })

  it('takes off a name that came written another way', async () => {
    const calls = filtered()
    await renderApp('/biblioteca?studios=%5B%22WIT%20STUDIO%22%5D')
    await open()
    await waitFor(() => expect(asked(calls)).toContain('studio=WIT'))

    await userEvent.click(await screen.findByRole('button', { name: 'Tirar Wit Studio' }))

    await waitFor(() => expect(asked(calls)).not.toContain('studio='))
    expect(screen.queryByRole('button', { name: /Tirar/ })).not.toBeInTheDocument()
  })
})

describe('address of the library', () => {
  it('ignores what makes no sense', () => {
    expect(parseLibrarySearch({ status: ['Planning', 'nope'], min: 3, sort: 'drop', tags: 'x', q: 5 })).toEqual({
      status: ['Planning'],
    })
    expect(parseLibrarySearch({ from: 30, to: '2001', genres: 'x', platforms: [7], played: ['PC'] })).toEqual({
      played: ['PC'],
    })
  })
})
