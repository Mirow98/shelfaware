import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Completion, Featured, Ranked, Shelf, Suggestion } from '../app/discover'
import { ME, mockServer, renderApp } from '../test-app'
import { parseDiscoverSearch } from './discover-search'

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

const reason = (kind: Featured['reason']['kind'], title: string | null = null, score: number | null = null) => ({
  kind,
  title,
  score,
  genre: null,
  media_type: null,
})

const featured = (id: number, name: string, extra: Partial<Suggestion> = {}): Featured => ({
  ...card(id, name, extra),
  reason: reason('seen', 'O Farol'),
})

const ranked = (position: number, name: string, extra: Partial<Ranked> = {}): Ranked => ({
  position,
  media_type: 'movie',
  source: 'tmdb',
  media_id: String(100 + position),
  title: name,
  image: null,
  year: 2025,
  genres: ['Drama'],
  item_id: null,
  status: null,
  score: null,
  ...extra,
})

const SHELF: Shelf = {
  base: 'recent',
  reason: reason('score', 'Colosso', 10),
  cards: [card(21, 'Raposa'), card(22, 'Ronin'), card(23, 'Cometa'), card(24, 'Nuvens')],
}

type Options = {
  featured?: Featured[]
  shelves?: Shelf[]
  ranking?: Ranked[]
  supported?: boolean
  preparing?: boolean
  dismissed?: object[]
  refuse?: boolean
  renewable?: boolean
  complete?: Completion[]
  draws?: object[]
}

function server(options: Options = {}, me: object = ME) {
  const sent: { path: string; body: Record<string, unknown> }[] = []
  const calls = mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, me]
    if (body) sent.push({ path, body: JSON.parse(body) })
    if (path.endsWith('/discover/ranking/')) {
      return [200, { preparing: false, genres: ['Drama', 'Comedy'], taste: ['Drama'], results: options.ranking ?? [] }]
    }
    if (path.endsWith('/discover/dismissed/')) return [options.refuse ? 500 : 204]
    if (path.endsWith('/discover/')) {
      return [
        200,
        {
          supported: options.supported ?? true,
          preparing: options.preparing ?? false,
          featured: options.featured ?? [featured(1, 'Porto Alto'), featured(2, 'Linha 9'), featured(3, 'Herdeiras')],
          shelves: options.shelves ?? [],
          renewable: options.renewable ?? false,
          complete: options.complete ?? [],
          dismissed: options.dismissed ?? [],
        },
      ]
    }
    if (path.endsWith('/library/') && method === 'POST') {
      return options.refuse ? [503] : [201, { title: { id: 9, title: 'Porto Alto', status: 'Planning' }, entry_id: 5 }]
    }
    if (path.includes('/entries/')) return [204]
    return [200, {}]
  })
  return { calls, sent }
}

const spotlight = () => screen.findByRole('region', { name: 'Sugestão em destaque' })
const heading = async () => within(await spotlight()).getByRole('heading', { level: 2 })

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

/** Dá uma nota inteira nas estrelas, pelo teclado. */
async function score(user: ReturnType<typeof userEvent.setup>, wanted: number) {
  screen.getByRole('slider', { name: 'Que nota?' }).focus()
  await user.keyboard(`{End}${'{ArrowLeft}'.repeat((10 - wanted) * 2)}{Enter}`)
}

describe('featured suggestion', () => {
  it('shows one title with its reason and passes without recording', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    const card = await spotlight()
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Porto Alto')
    expect(within(card).getByText('Porque você viu O Farol')).toBeInTheDocument()
    expect(within(card).getByText('Filme · 2024 · 1 h 48 min · Drama')).toBeInTheDocument()
    expect(within(card).getByText('1 de 3')).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Próxima sugestão' }))
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Linha 9')
    await user.click(within(card).getByRole('button', { name: 'Sugestão anterior' }))
    await user.click(within(card).getByRole('button', { name: 'Sugestão anterior' }))
    expect(within(card).getByText('3 de 3')).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('puts it in the queue, shows the next and undoes', async () => {
    const { calls, sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Quero assistir' }))
    expect(await heading()).toHaveTextContent('Linha 9')
    expect(sent[0].body).toEqual({ media_type: 'movie', source: 'tmdb', media_id: '1', status: 'Planning' })
    const card = await spotlight()
    expect(within(card).getByText('guardado para depois')).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(calls).toContain('DELETE /api/shelfaware/v1/entries/movie/5/'))
    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto Alto'))
  })

  it('asks the date and the score, with no date preselected', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Já vi' }))
    expect(screen.getByRole('button', { name: 'Sem data' })).toHaveAttribute('aria-pressed', 'true')
    await score(user, 9)

    expect(sent[0].body).toMatchObject({ status: 'Completed', score: 9, date: null })
    expect(await heading()).toHaveTextContent('Linha 9')
  })

  it('gives the focus back when "Já vi" closes', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Já vi' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Já vi' })).toHaveFocus()

    await user.keyboard('{Enter}')
    await score(user, 7)
    expect(screen.getByRole('button', { name: 'Já vi' })).toHaveFocus()
  })

  it('sends the chosen day, without a score when asked', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Já vi' }))
    await user.click(screen.getByRole('button', { name: 'Outro dia' }))
    const day = screen.getByLabelText('Dia em que viu')
    await user.clear(day)
    await user.type(day, '2026-03-05')
    await user.click(screen.getByRole('button', { name: 'Sem nota' }))

    expect(sent[0].body).toMatchObject({ status: 'Completed', score: null, date: '2026-03-05T12:00' })
  })

  it('does not offer "Já vi" for what is not out', async () => {
    server({ featured: [featured(1, 'Amanhã', { released: false, media_type: 'game', source: 'igdb' })] })
    await renderApp('/app/descobrir')

    expect(await screen.findByRole('button', { name: 'Quero jogar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Já joguei' })).not.toBeInTheDocument()
  })

  it('dismisses, says there is nothing left and undoes', async () => {
    const { calls, sent } = server({ featured: [featured(1, 'Porto Alto')] })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Nunca sugerir' }))
    const card = await spotlight()
    expect(within(card).getByText(/Sem sugestão nova por agora/)).toBeInTheDocument()
    expect(sent[0].body).toEqual({ media_type: 'movie', source: 'tmdb', media_id: '1', title: 'Porto Alto', later: false })

    await user.click(within(card).getByRole('button', { name: 'Desfazer' }))
    await waitFor(() =>
      expect(calls).toContain('DELETE /api/shelfaware/v1/discover/dismissed/?media_type=movie&source=tmdb&media_id=1'),
    )
    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto Alto'))
  })

  it('brings the title back when the server refuses', async () => {
    server({ refuse: true })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Quero assistir' }))
    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto Alto'))
    expect(within(await spotlight()).queryByText('guardado para depois')).not.toBeInTheDocument()
  })
})

describe('bringing back from the list', () => {
  it('takes the message off the card too', async () => {
    server({ dismissed: [{ media_type: 'movie', source: 'tmdb', media_id: '1', title: 'Porto Alto' }] })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Nunca sugerir' }))
    expect(within(await spotlight()).getByText('não será mais sugerido')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Fora das sugestões (1)' }))
    await user.click(screen.getByRole('button', { name: 'Voltar a sugerir Porto Alto' }))
    await waitFor(() => expect(screen.queryByText('não será mais sugerido')).not.toBeInTheDocument())
  })
})

describe('undo after changing the media', () => {
  it('returns to the title that was answered', async () => {
    const all = [featured(8, 'Uma Série'), featured(1, 'Porto Alto'), featured(2, 'Linha 9'), featured(3, 'Herdeiras')]
    const movies = all.slice(1)
    let added = false
    mockServer((path, method, url) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/library/') && method === 'POST') {
        added = true
        return [201, { title: { id: 9, title: 'Porto Alto', status: 'Planning' }, entry_id: 5 }]
      }
      if (path.includes('/entries/')) {
        added = false
        return [204]
      }
      if (path.endsWith('/discover/ranking/')) return [200, { preparing: false, genres: [], taste: [], results: [] }]
      const list = url.searchParams.get('media') === 'movie' ? movies : all
      return [
        200,
        {
          supported: true,
          preparing: false,
          featured: added ? list.slice(1) : list,
          renewable: false,
          shelves: [],
          complete: [],
          dismissed: [],
        },
      ]
    })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await spotlight()
    await user.click(screen.getByRole('button', { name: /^Mídia:/ }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Filmes' }))
    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto Alto'))

    await user.click(screen.getByRole('button', { name: 'Quero assistir' }))
    await user.click(within(await spotlight()).getByRole('button', { name: 'Desfazer' }))

    await waitFor(async () => expect(await heading()).toHaveTextContent('Porto Alto'))
    expect(within(await spotlight()).getByText('1 de 3')).toBeInTheDocument()
  })
})

describe('shelves', () => {
  it('name their reason and remember the base in the address', async () => {
    const { calls } = server({ shelves: [SHELF] })
    const user = userEvent.setup()
    const { history } = await renderApp('/app/descobrir')

    const list = await screen.findByRole('list', { name: 'Porque você deu 10 a Colosso' })
    expect(within(list).getByRole('link', { name: 'Raposa' })).toHaveAttribute('href', '/app/titulo/movie/tmdb/21')

    await user.click(screen.getByRole('button', { name: 'Pelos favoritos' }))
    await waitFor(() => expect(history.location.search).toBe('?base=favorite'))
    await waitFor(() => expect(calls).toContain('GET /api/shelfaware/v1/discover/?base=favorite&page=0'))
  })

  it('takes a dismissed card off the shelf, with undo in the notice', async () => {
    server({ shelves: [SHELF] })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Nunca sugerir: Raposa' }))
    expect(screen.queryByRole('link', { name: 'Raposa' })).not.toBeInTheDocument()
    expect(await screen.findByText('Raposa não será mais sugerido')).toBeInTheDocument()
  })

  it('only offers to dismiss what is already in the queue', async () => {
    const queued: Shelf = {
      base: 'queue',
      reason: reason('queue_night'),
      cards: [card(31, 'Maré', { item_id: 3, year: null })],
    }
    server({ shelves: [queued] })
    await renderApp('/app/descobrir?base=queue')

    const list = await screen.findByRole('list', { name: 'Dos seus desejados: cabem numa noite' })
    expect(within(list).getByRole('button', { name: 'Nunca sugerir dos desejados: Maré' })).toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: 'Quero assistir: Maré' })).not.toBeInTheDocument()
    expect(within(list).getByText('1 h 48 min')).toBeInTheDocument()
  })

  it('lists what was dismissed and brings it back', async () => {
    const { calls } = server({ dismissed: [{ media_type: 'tv', source: 'tmdb', media_id: '7', title: 'Colina Verde' }] })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Fora das sugestões (1)' }))
    await user.click(screen.getByRole('button', { name: 'Voltar a sugerir Colina Verde' }))
    await waitFor(() =>
      expect(calls).toContain('DELETE /api/shelfaware/v1/discover/dismissed/?media_type=tv&source=tmdb&media_id=7'),
    )
  })
})

describe('ranking', () => {
  const RANKING = [
    ranked(1, 'Primeiro'),
    ranked(2, 'Segundo', { status: 'Completed', score: 9, item_id: 4 }),
    ranked(4, 'Quarto'),
    ranked(5, 'Quinto', { status: 'Planning', item_id: 6 }),
  ]

  it('marks what the user has and puts the rest in the queue', async () => {
    const { sent } = server({ ranking: RANKING })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    const panel = await screen.findByRole('region', { name: /Em alta no mundo/ })
    expect(await within(panel).findByText('Visto · ★ 9')).toBeInTheDocument()
    expect(within(panel).getByText('Nos seus desejados')).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Quero assistir: Segundo' })).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Quero assistir: Quarto' }))
    expect(sent[0].body).toMatchObject({ media_id: '104', status: 'Planning' })
    expect(within(panel).queryByRole('button', { name: 'Quero assistir: Quarto' })).not.toBeInTheDocument()
  })

  it('filters by taste and by the chosen genres', async () => {
    const { calls } = server({ ranking: RANKING })
    const user = userEvent.setup()
    await renderApp('/app/descobrir')

    await user.click(await screen.findByRole('button', { name: 'Do meu gosto' }))
    expect(await screen.findByText('Você gosta de Drama, pelo que já viu.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Escolher gêneros' }))
    await user.click(await screen.findByRole('button', { name: 'Comédia' }))
    await waitFor(() =>
      expect(calls).toContain('GET /api/shelfaware/v1/discover/ranking/?media=movie&mode=genres&genre=Comedy'),
    )
  })

  it('follows the media chosen at the top', async () => {
    localStorage.setItem('shelfaware.media', 'game')
    const { calls } = server()
    await renderApp('/app/descobrir')

    expect(await screen.findByRole('button', { name: 'Jogos', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filmes' })).toBeDisabled()
    expect(calls).toContain('GET /api/shelfaware/v1/discover/?media=game&base=mixed&page=0')
  })
})

describe('screen states', () => {
  it('says a media has no suggestions yet', async () => {
    server({ supported: false, featured: [] }, { ...ME, media_types: ['book'] })
    await renderApp('/app/descobrir')

    expect(await screen.findByText(/as sugestões são só de filmes/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Sugestão em destaque' })).not.toBeInTheDocument()
  })

  it('says the suggestions are being prepared', async () => {
    server({ preparing: true, featured: [] })
    await renderApp('/app/descobrir')

    expect(await screen.findByText(/sendo preparadas/)).toBeInTheDocument()
  })

  it('reads only the bases it knows', () => {
    expect(parseDiscoverSearch({ base: 'queue' })).toEqual({ base: 'queue' })
    expect(parseDiscoverSearch({ base: 'mixed' })).toEqual({ base: undefined })
    expect(parseDiscoverSearch({ base: 'x' })).toEqual({ base: undefined })
  })
})
