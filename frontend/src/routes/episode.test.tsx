import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Title } from '../components/title'
import type { EpisodePage } from '../app/episodePage'
import type { TitleData } from '../app/titleData'
import { ME, mockServer, renderApp } from '../test-app'

const SHOW: Title = {
  id: 5,
  media_type: 'tv',
  source: 'tmdb',
  media_id: '8',
  title: 'O Farol Sete',
  image: null,
  status: 'In progress',
  score: null,
  progress: 3,
  finished_at: null,
  added_at: '2026-12-01T12:00:00Z',
  quick_action: 'episode',
  yamtrack_url: '/details/tmdb/tv/8/o-farol-sete',
  colors: null,
  favorite: false,
  tags: [],
  played_on: [],
  on_steam: false,
  steam_last_played: null,
}

const DATA: TitleData = {
  track_time: false,
  group: null,
  moved: false,
  title: SHOW,
  achievements: null,
  viewings: [],
  numbers: {
    times: 0,
    watched: 3,
    consumed: 3,
    first: null,
    last: null,
    this_week: null,
    last_session: null,
  },
}

const PAGE: EpisodePage = {
  media_type: 'tv',
  source: 'tmdb',
  media_id: '8',
  title: 'O Farol Sete',
  image: null,
  season: 2,
  episode: {
    number: 4,
    title: 'A lâmpada apagada',
    overview: 'A luz falha na pior noite.',
    air_date: '2025-12-22',
    released: true,
    can_mark: true,
    runtime_minutes: 48,
    image: null,
    viewings: [],
    code: 's2e4',
    score: null,
    favorite: false,
    special: null,
    seen: false,
  },
  record: { score: null, note: '', favorite: false },
  can_record: true,
  siblings: [
    { code: 's2e3', number: 3, title: 'O vigia', image: 'https://example.test/3.jpg', seen: true, score: 9 },
    { code: 's2e4', number: 4, title: 'A lâmpada apagada', image: 'https://example.test/4.jpg', seen: false, score: null },
  ],
  previous: 's2e3',
  next: 's3e1',
  source_url: null,
  failed: false,
}

const PATH = '/titulo/tv/tmdb/8/episodio/s2e4'
const API = '/api/shelfaware/v1/titles/tv/tmdb/8/episodes/s2e4/'

const NOTHING = {
  score: null,
  votes: 0,
  score_url: null,
  cast: [],
  directors: [],
  writers: [],
  storyboard: [],
  animation: [],
  guests: [],
  pictures: [],
  videos: [],
  source_url: null,
}

const CREDITS = {
  ...NOTHING,
  score: 8.4,
  votes: 14615,
  score_url: 'https://www.imdb.com/title/tt13293602/',
  cast: [{ name: 'Kana', character: 'Coco', image: null }],
  directors: ['Haru'],
  animation: ['Emi', 'Aki'],
  guests: [{ name: 'Sora', character: 'Vendedora', image: null }],
  source_url: 'https://www.themoviedb.org/tv/8/season/2/episode/4',
}

type Options = { page?: [number, unknown]; data?: TitleData; credits?: [number, unknown] }

function server({ page = [200, PAGE], data = DATA, credits = [200, NOTHING] }: Options = {}) {
  const sent: [string, string, unknown][] = []
  let record = { ...PAGE.record! }
  mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (method !== 'GET') sent.push([method, path, body ? JSON.parse(body) : null])
    if (method === 'PATCH') {
      record = { ...record, ...JSON.parse(body) }
      return [200, record]
    }
    if (method === 'POST') return [200, { title: SHOW, season: 2, episode: 4, amount: 1, undo: 'token' }]
    if (path.endsWith('/credits/')) return credits as [number, unknown]
    // Depois de gravar, a página relida traz o que ficou.
    if (path.includes('/episodes/')) {
      const [status, body] = page
      return [status, (body as EpisodePage).record ? { ...(body as EpisodePage), record } : body]
    }
    if (path.includes('/titles/')) return [200, data]
    return [200, { results: [] }]
  })
  return { sent }
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }),
  )
})

afterEach(() => vi.unstubAllGlobals())

describe('episode page', () => {
  it('tells the episode, leads back to the season and on to the next one', async () => {
    server()
    await renderApp(PATH)

    expect(await screen.findByRole('heading', { level: 1, name: 'A lâmpada apagada' })).toBeInTheDocument()
    expect(screen.getByText('A luz falha na pior noite.')).toBeInTheDocument()
    expect(screen.getByText('Temporada 2 · Episódio 4')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'O Farol Sete' })).toHaveAttribute('href', '/app/titulo/tv/tmdb/8?tab=episodes&season=2')
    expect(screen.getByRole('link', { name: 'Anterior' })).toHaveAttribute('href', '/app/titulo/tv/tmdb/8/episodio/s2e3')
    expect(screen.getByRole('link', { name: 'Próximo' })).toHaveAttribute('href', '/app/titulo/tv/tmdb/8/episodio/s3e1')
  })

  it('shows the season beside it, and hides the picture of what was not seen', async () => {
    server()
    const user = userEvent.setup()
    await renderApp(PATH)

    const strip = await screen.findByRole('navigation', { name: 'Outros episódios' })
    expect(within(strip).getByRole('link', { name: /A lâmpada apagada/ })).toHaveAttribute('aria-current', 'page')
    expect(within(strip).getByRole('link', { name: /O vigia/ })).toHaveAttribute('href', '/app/titulo/tv/tmdb/8/episodio/s2e3')
    expect(within(strip).getByRole('link', { name: 'Temporada 3' })).toBeInTheDocument()
    // Só o que não foi visto tem a imagem coberta.
    const cover = within(strip).getByRole('button', { name: 'Mostrar imagem' })
    await user.click(cover)
    expect(within(strip).queryByRole('button', { name: 'Mostrar imagem' })).not.toBeInTheDocument()
  })

  it('saves the score at once and takes it back', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp(PATH)

    const slider = await screen.findByRole('slider', { name: 'Nota' })
    slider.focus()
    await user.keyboard('{End}{Enter}')
    await waitFor(() => expect(sent).toEqual([['PATCH', API, { score: 10 }]]))
    await user.click(await screen.findByRole('button', { name: 'Desfazer' }))

    await waitFor(() => expect(sent[1]).toEqual(['PATCH', API, { score: null }]))
    await waitFor(() => expect(screen.getByRole('slider', { name: 'Nota' })).toHaveAttribute('aria-valuetext', 'Sem nota'))
  })

  it('keeps the favourite and the note', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp(PATH)

    await user.click(await screen.findByRole('button', { name: 'Favorito' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorito' })).toHaveAttribute('aria-pressed', 'true'))
    await user.type(screen.getByRole('textbox', { name: 'Anotação' }), 'Rever')
    await user.click(screen.getByRole('button', { name: 'Salvar anotação' }))

    await waitFor(() => expect(sent).toEqual([['PATCH', API, { favorite: true }], ['PATCH', API, { note: 'Rever' }]]))
  })

  it('marks it as watched after asking when', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp(PATH)

    await user.click(await screen.findByRole('button', { name: 'Marcar como visto' }))
    await user.click(await screen.findByRole('button', { name: 'Registrar' }))

    await waitFor(() => expect(sent[0]?.slice(0, 2)).toEqual(['POST', '/api/shelfaware/v1/items/5/seasons/2/episodes/4/']))
  })

  it('shows the times it was watched', async () => {
    const viewings = [{ id: 7, end_date: '2025-12-23T20:00:00-03:00' }]
    server({ page: [200, { ...PAGE, episode: { ...PAGE.episode, viewings, seen: true } }] })
    const user = userEvent.setup()
    await renderApp(PATH)

    const watched = await screen.findByRole('region', { name: 'Visto' })
    expect(within(watched).getByText('23 de dez. de 2025')).toBeInTheDocument()
    expect(within(watched).getByRole('button', { name: 'Ver de novo' })).toBeInTheDocument()
    await user.click(within(watched).getByRole('button', { name: 'Editar ou excluir datas' }))
    expect(await screen.findByRole('dialog', { name: 'O Farol Sete' })).toBeInTheDocument()
  })

  it('has nothing to record outside the library', async () => {
    server({ page: [200, { ...PAGE, record: null, can_record: false }], data: { ...DATA, title: null } })
    await renderApp(PATH)

    expect(await screen.findByRole('heading', { level: 1, name: 'A lâmpada apagada' })).toBeInTheDocument()
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar como visto' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('tells who made it and what the public thinks, block by block', async () => {
    server({ credits: [200, CREDITS] })
    await renderApp(PATH)

    expect(await screen.findByText('Haru')).toBeInTheDocument()
    expect(screen.getByText('Emi, Aki')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /8,4 de 10.*IMDb, 14\.615 votos/ })).toHaveAttribute('href', 'https://www.imdb.com/title/tt13293602/')
    expect(screen.getByText('Coco')).toBeInTheDocument()
    expect(screen.getByText('Vendedora')).toBeInTheDocument()
    expect(screen.queryByText('Roteiro')).not.toBeInTheDocument()
  })

  it('is the same page when the public source does not answer', async () => {
    server({ credits: [503, null] })
    await renderApp(PATH)

    expect(await screen.findByRole('slider', { name: 'Nota' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Quem fez' })).not.toBeInTheDocument()
  })

  it('says that there is no such episode', async () => {
    server({ page: [404, { detail: 'no' }] })
    await renderApp(PATH)

    expect(await screen.findByText('Episódio não encontrado.')).toBeInTheDocument()
  })
})
