// "Agora não", renovar, "Complete o que você começou", "Decidir por mim" e a
// seção "Descobrir" do Início.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Completion, Draw, Featured, Picked, Shelf, Suggestion } from '../app/discover'
import { ME, mockServer, renderApp } from '../test-app'

const card = (id: number, name: string, extra: Partial<Suggestion> = {}): Suggestion => ({
  media_type: 'movie',
  source: 'tmdb',
  media_id: String(id),
  title: name,
  image: null,
  year: 2024,
  released: true,
  genres: ['Drama'],
  minutes: 108,
  episodes: null,
  synopsis: `Sinopse de ${name}.`,
  colors: null,
  item_id: null,
  added_at: null,
  ...extra,
})

const featured = (id: number, name: string): Featured => ({
  ...card(id, name),
  reason: { kind: 'seen', title: 'O Farol', score: null, genre: null, media_type: null },
})

const completion = (id: number, name: string, extra: Partial<Completion> = {}): Completion => ({
  ...card(id, name),
  release_date: '2020-05-01',
  relation: 'collection',
  why: 'score',
  score: 9,
  start: { media_type: 'movie', source: 'tmdb', media_id: '900', title: 'Maré', image: null },
  ...extra,
})

const picked = (id: number, name: string, extra: Partial<Picked> = {}): Picked => ({
  ...card(id, name),
  total: 108,
  reason: null,
  ...extra,
})

const SHELF: Shelf = {
  base: 'recent',
  reason: { kind: 'seen', title: 'O Farol', score: null, genre: null, media_type: null },
  cards: [card(1, 'Porto Alto'), card(21, 'Raposa'), card(22, 'Ronin')],
}

type Options = {
  featured?: Featured[]
  shelves?: Shelf[]
  complete?: Completion[]
  renewable?: boolean
  /** As respostas do sorteio, pelos já sorteados. */
  draw?: (seen: string[], query: URLSearchParams) => Partial<Draw>
  home?: string[]
}

function server(options: Options = {}) {
  const sent: { method: string; path: string; body: Record<string, unknown> }[] = []
  const calls = mockServer((path, method, url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (body) sent.push({ method, path, body: JSON.parse(body) })
    if (path.endsWith('/home/layout/')) {
      const sections = (options.home ?? ['discover']).map((id) => ({ id, name: null }))
      return [200, { sections, available: [], media_types: ['movie', 'game'] }]
    }
    if (path.endsWith('/discover/ranking/')) return [200, { preparing: false, genres: [], taste: [], results: [] }]
    if (path.endsWith('/discover/dismissed/')) return [204]
    if (path.endsWith('/discover/pick/')) {
      const base = { count: 1, genres: ['Drama'], restarted: false, pick: picked(7, 'Sorteado') }
      return [200, { ...base, ...options.draw?.(url.searchParams.getAll('seen'), url.searchParams) }]
    }
    if (path.endsWith('/discover/')) {
      const page = Number(url.searchParams.get('page'))
      return [
        200,
        {
          supported: true,
          preparing: false,
          featured: options.featured ?? [featured(1 + 100 * page, `Porto ${page}`), featured(2 + 100 * page, 'Linha 9')],
          renewable: options.renewable ?? false,
          shelves: options.shelves ?? [],
          complete: options.complete ?? [],
          dismissed: [],
        },
      ]
    }
    if (path.endsWith('/library/') && method === 'POST') {
      return [201, { title: { id: 9, title: 'Sorteado', status: 'In progress' }, entry_id: 5 }]
    }
    if (path.includes('/entries/')) return [204]
    return [200, {}]
  })
  return { calls, sent }
}

const spotlight = () => screen.findByRole('region', { name: 'Sugestão em destaque' })
const heading = async (level = 2) => within(await spotlight()).getByRole('heading', { level })

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('not now and refresh', () => {
  it('leaves a title out for a while, and undoes', async () => {
    const { calls, sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Agora não' }))

    expect(await heading()).toHaveTextContent('Linha 9')
    expect(sent[0].body).toMatchObject({ media_id: '1', later: true })
    expect(within(await spotlight()).getByText('fora por uma semana')).toBeInTheDocument()

    await user.click(within(await spotlight()).getByRole('button', { name: 'Desfazer' }))
    await waitFor(() =>
      expect(calls).toContain('DELETE /api/shelfaware/v1/discover/dismissed/?media_type=movie&source=tmdb&media_id=1'),
    )
    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto 0'))
  })

  it('brings the next twenty and remembers which', async () => {
    const { calls } = server({ renewable: true })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Renovar' }))

    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto 1'))
    expect(calls).toContain('GET /api/shelfaware/v1/discover/?base=mixed&page=1')
    expect(localStorage.getItem('shelfaware.discover.page')).toBe('1')
  })

  it('has nothing to refresh without other titles', async () => {
    server()
    await renderApp('/app/descobrir')

    await spotlight()
    expect(screen.queryByRole('button', { name: 'Renovar' })).not.toBeInTheDocument()
  })
})

describe('finish what you started', () => {
  it('says only what is known of when it comes out', async () => {
    const coming = { released: false, why: 'finished' as const, score: null }
    server({
      complete: [
        completion(41, 'Só o mês', { ...coming, release_date: '2099-10-01' }),
        completion(42, 'Só o ano', { ...coming, release_date: '2098-01-01' }),
        completion(43, 'Sem data', { ...coming, release_date: null }),
      ],
    })
    await renderApp('/app/descobrir')

    const section = await screen.findByRole('region', { name: 'Complete o que você começou' })
    expect(within(section).getByText('Estreia em outubro de 2099.')).toBeInTheDocument()
    expect(within(section).getByText('Estreia em 2098.')).toBeInTheDocument()
    expect(within(section).getByText('Ainda sem data.')).toBeInTheDocument()
  })

  it('says what continues what, and why', async () => {
    const { sent } = server({
      complete: [
        completion(31, 'Maré 2'),
        completion(32, 'Depois', { released: false, release_date: '2099-01-08', why: 'finished', score: null }),
      ],
    })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    const section = await screen.findByRole('region', { name: 'Complete o que você começou' })
    expect(within(section).getAllByText('Coleção de Maré')).toHaveLength(2)
    expect(within(section).getByText('Você deu 9.')).toBeInTheDocument()
    expect(within(section).getByText('Estreia em 8 de janeiro de 2099.')).toBeInTheDocument()

    await user.click(within(section).getAllByRole('button', { name: 'Quero assistir' })[0])
    await waitFor(() => expect(within(section).queryByText('Maré 2')).not.toBeInTheDocument())
    expect(sent[0].body).toMatchObject({ media_id: '31', status: 'Wanted' })
  })

  it('says so when there is nothing', async () => {
    server()
    await renderApp('/app/descobrir')

    expect(await screen.findByText(/Nada para completar aqui/)).toBeInTheDocument()
  })
})

describe('choose for me', () => {
  const dialog = () => screen.findByRole('dialog', { name: 'Decidir por mim' })

  it('offers to look into what is owned or wanted when the queue has nothing', async () => {
    server({
      draw: (_seen, params) => (params.get('origin') === 'held' ? { count: 1 } : { count: 0, pick: null }),
    })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: /Uma noite/ }))
    const panel = await dialog()
    await user.click(await within(panel).findByRole('button', { name: 'Procurar nos adquiridos e desejados' }))

    expect(await within(panel).findByText('1 opção com essas respostas')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Adquirido ou desejado' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('draws with the time chosen on the card, and another one', async () => {
    const titles = [picked(7, 'Sorteado'), picked(8, 'Outro', { total: 900 })]
    const { calls } = server({ draw: (seen) => ({ count: 2, pick: titles[seen.length] }) })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: /Uma noite/ }))
    const panel = await dialog()
    expect(await within(panel).findByRole('heading', { name: 'Sorteado' })).toBeInTheDocument()
    expect(within(panel).getByText('1 h 48 min, cabe numa noite')).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Outra' }))
    expect(await within(panel).findByRole('heading', { name: 'Outro' })).toBeInTheDocument()
    expect(calls).toContain('GET /api/shelfaware/v1/discover/pick/?origin=queue&time=night&seen=tmdb%3Amovie%3A7')
  })

  it('asks the four questions and says when nothing fits', async () => {
    server({ draw: (_, query) => (query.get('time') === 'weeks' ? { count: 0, pick: null } : { count: 3 }) })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Escolher mídia e gênero' }))
    const panel = await dialog()
    for (const name of ['Quanto tempo você tem?', 'O quê?', 'Gênero', 'De onde?']) {
      expect(within(panel).getByRole('group', { name })).toBeInTheDocument()
    }
    expect(await within(panel).findByText('3 opções com essas respostas')).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Algumas semanas' }))
    expect(await within(panel).findByText(/Nada com essa combinação/)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Escolher um' })).toBeDisabled()
  })

  it('starts a new title and undoes, and gives the focus back', async () => {
    const { calls, sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    const opener = await screen.findByRole('button', { name: /Um fim de semana/ })
    await user.click(opener)
    const panel = await dialog()
    await user.click(await within(panel).findByRole('button', { name: 'Começar a ver' }))

    expect(await within(panel).findByText('Assistindo')).toBeInTheDocument()
    expect(sent[0].body).toEqual({ media_type: 'movie', source: 'tmdb', media_id: '7', status: 'In progress' })
    await user.click(within(panel).getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(calls).toContain('DELETE /api/shelfaware/v1/entries/movie/5/'))

    await user.keyboard('{Escape}')
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('changes the status of a title of the queue', async () => {
    const { sent } = server({ draw: () => ({ pick: picked(7, 'Sorteado', { item_id: 44 }) }) })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: /Uma noite/ }))
    await user.click(await within(await dialog()).findByRole('button', { name: 'Começar a ver' }))

    await waitFor(() =>
      expect(sent[0]).toEqual({ method: 'PATCH', path: '/api/shelfaware/v1/items/44/', body: { status: 'In progress' } }),
    )
  })
})

describe('the section on Início', () => {
  it('has the featured card, the shelf without it and a way to the screen', async () => {
    const { sent } = server({ shelves: [SHELF] })
    const user = userEvent.setup()
    await renderApp('/app/')

    const section = await screen.findByRole('region', { name: 'Descobrir' })
    expect(await heading(3)).toHaveTextContent('Porto 0')
    const shelf = within(section).getByRole('list', { name: 'Sugestões para você' })
    expect(within(shelf).getByRole('link', { name: 'Raposa' })).toBeInTheDocument()
    expect(within(shelf).queryByRole('link', { name: 'Porto Alto' })).not.toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'Ver tudo' })).toHaveAttribute('href', '/app/descobrir')

    await user.click(within(await spotlight()).getByRole('button', { name: 'Agora não' }))
    expect(await heading(3)).toHaveTextContent('Linha 9')
    expect(sent[0].body).toMatchObject({ later: true })
  })

  it('is not shown with nothing to suggest', async () => {
    const { calls } = server({ featured: [], shelves: [] })
    await renderApp('/app/')

    await waitFor(() => expect(calls.some((call) => call.includes('/discover/?'))).toBe(true))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Descobrir' })).not.toBeInTheDocument())
  })
})
