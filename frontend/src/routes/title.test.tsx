import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AnimeEntry, AnimeGroup, Season, TitleCard, TitleData, TitleInfo } from '../app/titleData'
import { ME, mockServer, renderApp } from '../test-app'
import type { Title } from '../components/title'
import { STATUSES } from './library-search'

const SHOW: Title = {
  id: 5,
  media_type: 'tv',
  source: 'tmdb',
  media_id: '8',
  title: 'O Farol Sete',
  image: null,
  status: 'In progress',
  score: 8.5,
  progress: 3,
  finished_at: null,
  added_at: '2026-12-01T12:00:00Z',
  quick_action: 'episode',
  yamtrack_url: '/details/tmdb/tv/8/o-farol-sete',
  colors: null,
  favorite: true,
  tags: ['ver a dois'],
  played_on: [],
  on_steam: false,
  steam_last_played: null,
}

const DATA: TitleData = {
  track_time: true,
  group: null,
  moved: false,
  title: SHOW,
  achievements: null,
  viewings: [],
  numbers: {
    times: 0,
    watched: 11,
    consumed: 11,
    first: '2025-11-03T20:00:00-03:00',
    last: '2025-12-16T20:00:00-03:00',
    this_week: null,
    last_session: null,
  },
}

const INFO: TitleInfo = {
  title: 'O Farol Sete',
  image: null,
  synopsis: 'Irene aceita o posto de faroleira.',
  genres: ['Suspense'],
  score: 8.3,
  score_count: 1204,
  source_name: 'The Movie Database',
  source_url: null,
  external_links: [],
  release_date: '2025-10-01',
  runtime_minutes: 48,
  episodes: 18,
  format: 'TV',
  airing_status: 'Returning Series',
  studios: ['Cabo Branco Filmes'],
  developers: [],
  publishers: [],
  languages: ['Portuguese'],
  platforms: [],
  country: null,
  cast: [],
  cast_source: null,
  sequence: null,
  extras: [],
  gallery: null,
  related: [],
  similar: [],
  providers: null,
  time_to_beat: null,
  seasons: [
    { number: 1, name: 'Temporada 1', episodes: 8, watched: 8, first_air_date: '2025-10-01' },
    { number: 2, name: 'Temporada 2', episodes: 10, watched: 3, first_air_date: '2025-12-01' },
  ],
  up_next: { season: 2, episode: 4, title: 'A lâmpada apagada', air_date: '2025-12-22', released: true, seen: false },
  next_airing: null,
  next_part: null,
}

/** Responde a pergunta da data com o momento de agora. */
const confirmDate = async () => userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))
const NOW = { date: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/) }

const episode = (number: number, seen: boolean, released = true): Season['episodes'][number] => ({
  number,
  title: `Capítulo ${number}`,
  overview: '',
  air_date: released ? '2025-12-01' : '2099-01-01',
  released,
  can_mark: released,
  runtime_minutes: 48,
  image: null,
  viewings: seen ? [{ id: 100 + number, end_date: '2025-12-10T20:00:00-03:00' }] : [],
  code: `s2e${number}`,
  score: null,
  favorite: false,
})

const SEASON: Season = {
  number: 2,
  episodes: [episode(1, true), episode(4, false), episode(5, false, false)],
  orphans: [],
  score: null,
  average: null,
  can_score: true,
}

type Options = { data?: TitleData; info?: [number, unknown]; tags?: string[]; season?: Season }

const animeEpisode = (number: number, more: object = {}) => ({
  number,
  special: null,
  title: `Andar ${number}`,
  overview: '',
  air_date: '2020-01-01',
  released: true,
  can_mark: true,
  runtime_minutes: 24,
  image: null,
  viewings: [],
  seen: false,
  code: String(number),
  score: null,
  favorite: false,
  ...more,
})

const seen = { seen: true, viewings: [{ id: 41, end_date: null }] }

const ANIME_LIST = {
  episodes: [animeEpisode(1, seen), animeEpisode(2), animeEpisode(3, seen), animeEpisode(4)],
  specials: [animeEpisode(1, { special: 900, title: 'O Recreio' })],
  next: 4,
  failed: false,
  source_url: 'https://thetvdb.com/dereferrer/series/1',
}

function server({ data = DATA, info = [200, INFO], tags = [], season = SEASON }: Options = {}) {
  const sent: [string, string, unknown][] = []
  const calls = mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/tags/')) return [200, { results: tags }]
    if (path.endsWith('/info/')) return info as [number, unknown]
    if (method === 'GET' && path.includes('/seasons/')) return [200, season]
    if (method === 'GET' && path.includes('/titles/anime/') && path.endsWith('/episodes/')) return [200, ANIME_LIST]
    if (method === 'GET' && path.includes('/titles/')) return [200, data]
    if (method !== 'GET') sent.push([method, path, body ? JSON.parse(body) : null])
    if (path.endsWith('/group/undo/')) return [204, null]
    if (path.endsWith('/group/')) return [200, { undo: 'token' }]
    if (path.endsWith('/progress/')) return [200, { title: SHOW, season: 2, episode: 4, undo: 'token' }]
    if (path.includes('/seasons/')) return [200, { title: SHOW, season: 2, episode: 4, amount: 1, undo: 'token' }]
    if (method === 'POST' && /\/(episodes|specials)\//.test(path)) return [200, { title: SHOW, episode: 2, amount: 2, undo: 'token' }]
    if (method === 'DELETE' && /\/items\/\d+\/episodes\//.test(path)) return [200, SHOW]
    if (path.includes('/entries/') || path.includes('/episodes/')) return [200, {}]
    if (path.endsWith('/viewings/')) return [201, { title: SHOW, entry_id: 9 }]
    if (method === 'PATCH') return [200, { ...SHOW, ...JSON.parse(body) }]
    if (method === 'POST') return [201, { title: SHOW, entry_id: 3 }]
    return [200, { results: [] }]
  })
  return { calls, sent }
}

const PATH = '/titulo/tv/tmdb/8'

beforeEach(() => {
  localStorage.clear()
  // Tela larga: o painel fica ao lado, no topo.
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) => ({ matches: query.includes('min-width'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
  )
  vi.stubGlobal('scrollTo', () => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('title page', () => {
  it('says that a game is on the person\'s Steam', async () => {
    server({ data: { ...DATA, title: { ...SHOW, on_steam: true } } })
    await renderApp(PATH)

    expect(await screen.findByText('Na sua Steam')).toBeInTheDocument()
  })

  it('says when it was last played there', async () => {
    server({ data: { ...DATA, title: { ...SHOW, on_steam: true, steam_last_played: '2020-03-10T22:00:00-03:00' } } })
    await renderApp(PATH)

    expect(await screen.findByText(/Na sua Steam · jogado pela última vez em 10 de mar\. de 2020/)).toBeInTheDocument()
  })

  it('removes the title from the library only after asking', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp(PATH)

    await user.click(await screen.findByRole('button', { name: /^Status:/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Remover da biblioteca' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remover O Farol Sete da biblioteca?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(sent).toEqual([])

    await user.click(screen.getByRole('button', { name: /^Status:/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Remover da biblioteca' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover' }))

    await screen.findByText('O Farol Sete saiu da biblioteca.')
    expect(sent).toEqual([['DELETE', '/api/shelfaware/v1/items/5/', null]])
  })

  it('shows the facts, the numbers and what comes next', async () => {
    server()
    await renderApp(PATH)

    expect(await screen.findByRole('heading', { level: 1, name: 'O Farol Sete' })).toBeInTheDocument()
    expect(await screen.findByText('Cabo Branco Filmes')).toBeInTheDocument()
    expect(screen.getByText('No ar desde 2025')).toBeInTheDocument()
    expect(screen.getByText('48 min por episódio')).toBeInTheDocument()
    expect(screen.getByText('TMDB, 1.204 votos')).toBeInTheDocument()
    expect(screen.getByText('11 de 18 episódios')).toBeInTheDocument()
    expect(screen.getByText('faltam 7')).toBeInTheDocument()
    expect(screen.getByText('T2 E4, A lâmpada apagada')).toBeInTheDocument()
  })

  it('opens the library on what each company of a game made, among the games', async () => {
    localStorage.setItem('shelfaware.media', 'anime')
    const { calls } = server({ info: [200, { ...INFO, studios: [], developers: ['Nova'], publishers: ['Selo A', 'Selo B'] }] })
    await renderApp('/titulo/game/igdb/8')

    expect(await screen.findByRole('link', { name: 'Ver na biblioteca o que há de Selo B' })).toBeInTheDocument()
    expect(screen.getAllByText('Nova')).toHaveLength(2)
    expect(screen.queryByText('Estúdios')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Ver na biblioteca o que há de Nova' }))

    await waitFor(() => expect(calls.filter((call) => call.includes('/library/?')).at(-1)).toContain('developer=Nova'))
    expect(calls.filter((call) => call.includes('/library/?')).at(-1)).toContain('media=game')
  })

  it('names the character first in an anime, and credits who sent the cast', async () => {
    const cast = [
      { name: 'Romi Park', character: 'Edward Elric', image: 'https://artworks.thetvdb.com/banners/a.jpg' },
      { name: '', character: 'Pinako', image: null },
    ]
    server({ info: [200, { ...INFO, cast, cast_source: { name: 'TheTVDB', url: 'https://thetvdb.com/series/a' } }] })
    await renderApp('/titulo/anime/mal/8?tab=cast')

    const [first, second] = within(await screen.findByRole('tabpanel', { name: 'Elenco' })).getAllByRole('listitem')
    expect(first).toHaveTextContent(/^Edward ElricRomi Park$/)
    expect(second).toHaveTextContent(/^Pinako$/)
    expect(screen.getByRole('link', { name: 'Elenco: TheTVDB' })).toHaveAttribute('href', 'https://thetvdb.com/series/a')
  })

  it('names the actor first in a series, with no credit of its own', async () => {
    server({ info: [200, { ...INFO, cast: [{ name: 'Ana', character: 'Irene', image: null }] }] })
    await renderApp(`${PATH}?tab=cast`)

    const panel = within(await screen.findByRole('tabpanel', { name: 'Elenco' }))
    expect(panel.getByRole('listitem')).toHaveTextContent(/^AnaIrene$/)
    expect(panel.queryByRole('link')).not.toBeInTheDocument()
  })

  it('records the episode the button names', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Marcar T2 E4 como visto' }))
    expect(await screen.findByText('Quando você viu o T2 E4?')).toBeInTheDocument()
    expect(sent).toEqual([])
    await confirmDate()

    expect(await screen.findByText('O Farol Sete: T2 E4 visto.')).toBeInTheDocument()
    expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/items/5/progress/', NOW])
  })

  it('says when there is nothing left to watch', async () => {
    const { sent } = server({ info: [200, { ...INFO, up_next: null }] })
    await renderApp(PATH)

    const button = await screen.findByRole('button', { name: 'Você está em dia' })
    await userEvent.click(button)

    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(sent).toEqual([])
  })

  it('confirms before completing a series', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Status: Em andamento' }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Concluído' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como concluída' }))

    expect(sent).toEqual([['PATCH', '/api/shelfaware/v1/items/5/', { status: 'Completed' }]])
  })

  it('offers the two statuses beside the queue, named by the media, and undoes', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Status: Em andamento' }))
    const names = (await screen.findAllByRole('menuitemradio')).map((item) => item.textContent)
    expect(names).toEqual(['Em andamento', 'Quero assistir', 'Adquirido', 'Concluído', 'Pausado', 'Abandonado'])
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Adquirido' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))

    expect(sent).toEqual([
      ['PATCH', '/api/shelfaware/v1/items/5/', { status: 'Owned' }],
      ['PATCH', '/api/shelfaware/v1/items/5/', { status: 'In progress' }],
    ])
  })

  it('records an episode without a date in one press', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como visto: episódio 4' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

    expect(sent).toEqual([['POST', '/api/shelfaware/v1/items/5/seasons/2/episodes/4/', { date: null }]])
  })

  it('records the day picked', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como visto: episódio 4' }))
    fireEvent.change(await screen.findByLabelText('Data'), { target: { value: '2026-03-05T20:30' } })
    await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    expect(sent.map((one) => one[2])).toEqual([{ date: '2026-03-05T20:30' }])
  })

  it('records nothing when the date is not answered, and gives the focus back', async () => {
    const { sent } = server()
    await renderApp(PATH)
    const button = await screen.findByRole('button', { name: 'Marcar como visto: episódio 4' })

    await userEvent.click(button)
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(button).toHaveFocus())
    expect(sent).toEqual([])
  })

  it('asks when a movie was seen on completing it by the status', async () => {
    const movie: Title = { ...MOVIE, status: 'Planning' }
    const { sent } = server({ data: { ...DATA, title: movie }, info: [200, { ...INFO, seasons: [], up_next: null }] })
    await renderApp('/titulo/movie/tmdb/8')

    await userEvent.click(await screen.findByRole('button', { name: 'Status: Quero assistir' }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Concluído' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

    expect(sent).toEqual([['PATCH', '/api/shelfaware/v1/items/5/', { status: 'Completed', date: null }]])
  })

  it('draws each status beside its name', async () => {
    server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: /^Status: / }))

    const options = await screen.findAllByRole('menuitemradio')
    expect(options.map((option) => option.querySelector('[data-status]')?.getAttribute('data-status'))).toEqual(
      [...STATUSES],
    )
  })

  it('saves the own score on release of the stars, with undo', async () => {
    const { sent } = server()
    await renderApp(PATH)

    const score = await screen.findByRole('group', { name: 'Nota' })
    within(score).getByRole('slider', { name: 'Nota' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(sent).toEqual([])
    await userEvent.keyboard('{Enter}')

    expect(sent).toEqual([['PATCH', '/api/shelfaware/v1/items/5/', { score: 9 }]])
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))

    await waitFor(() => expect(sent.map((one) => one[2])).toEqual([{ score: 9 }, { score: 8.5 }]))
  })

  it('keeps the user data when the provider fails', async () => {
    server({ info: [503, { detail: 'provider_unavailable', provider: 'The Movie Database' }] })
    await renderApp(PATH)

    expect(await screen.findByText('The Movie Database não respondeu.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'O Farol Sete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status: Em andamento' })).toBeInTheDocument()
    expect(screen.getByText('11 episódios')).toBeInTheDocument()
  })

  it('offers to add a title that is not in the library', async () => {
    const { sent } = server({ data: { track_time: true, title: null, viewings: [], numbers: null, achievements: null, group: null, moved: false } })
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar: O Farol Sete' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Quero assistir' }))

    expect(sent[0]).toEqual([
      'POST',
      '/api/shelfaware/v1/library/',
      { media_type: 'tv', source: 'tmdb', media_id: '8', status: 'Planning' },
    ])
    expect(screen.queryByRole('button', { name: /^Status/ })).not.toBeInTheDocument()
  })

  it('says when the title does not exist', async () => {
    server({ data: { track_time: true, title: null, viewings: [], numbers: null, achievements: null, group: null, moved: false }, info: [404, { detail: 'not_found' }] })
    await renderApp(PATH)

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('Título não encontrado.')).toBeInTheDocument()
  })

  it('opens the library filtered by a tag', async () => {
    server()
    const { history } = await renderApp(PATH)

    await userEvent.click(await screen.findByRole('link', { name: 'Ver na Biblioteca os títulos com a tag ver a dois' }))

    expect(history.location.pathname).toBe('/app/biblioteca')
    expect(new URLSearchParams(history.location.search).get('tags')).toBe('["ver a dois"]')
  })

  it('adds an existing tag beside the genres, with undo', async () => {
    const { sent } = server({ tags: ['ver a dois', 'rever'] })
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar tag' }))
    expect(screen.getByRole('combobox', { name: 'Buscar ou criar' })).toHaveFocus()
    await userEvent.click(await screen.findByRole('option', { name: 'rever' }))

    // Continua aberto: dá para escolher outras.
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(sent.map((one) => one[2])).toEqual([{ tags: ['ver a dois', 'rever'] }])
    await userEvent.keyboard('{Escape}')
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))

    await waitFor(() => expect(sent.at(-1)?.[2]).toEqual({ tags: ['ver a dois'] }))
  })

  it('creates a tag by typing its name', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar tag' }))
    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar ou criar' }), 'Para o Halloween{Enter}')

    expect(sent.map((one) => one[2])).toEqual([{ tags: ['ver a dois', 'Para o Halloween'] }])
  })

  it('takes a tag out by its x, with undo, and keeps the focus on the plus', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: /ver a dois/ }))

    expect(screen.getByRole('button', { name: 'Adicionar tag' })).toHaveFocus()
    expect(sent.map((one) => one[2])).toEqual([{ tags: [] }])
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(sent.at(-1)?.[2]).toEqual({ tags: ['ver a dois'] }))
  })

  it('refuses a tag beyond the limit', async () => {
    const tags = Array.from({ length: 20 }, (_, index) => `t${index}`)
    const { sent } = server({ data: { ...DATA, title: { ...SHOW, tags } } })
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Adicionar tag' }))
    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar ou criar' }), 'mais uma{Enter}')

    expect(await screen.findByText(/no máximo 20/i)).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('names the plus on a title without genres or tags', async () => {
    server({ data: { ...DATA, title: { ...SHOW, tags: [] } }, info: [200, { ...INFO, genres: [] }] })
    await renderApp(PATH)

    expect(await screen.findByRole('button', { name: 'Adicionar tag' })).toHaveTextContent('Adicionar tag')
  })

  it('shows only the tabs that have content and keeps the chosen one in the address', async () => {
    server({
      info: [
        200,
        {
          ...INFO,
          similar: [
            {
              media_type: 'tv',
              source: 'tmdb',
              media_id: '9',
              title: 'Maré Alta',
              image: null,
              item_id: null,
              status: null,
              progress: null,
              finished_at: null,
              added_at: '2026-12-01T12:00:00Z',
              release_date: null,
            },
          ],
          providers: { region: null, services: [] },
        },
      ],
    })
    const { history } = await renderApp(PATH)

    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Episódios', 'Parecidos', 'Detalhes'])
    expect(screen.getByText('3 de 10 vistos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Escolha sua região nas preferências do Yamtrack' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Parecidos' }))

    expect(history.location.search).toBe('?tab=similar')
    expect(screen.getByRole('link', { name: 'Maré Alta' })).toHaveAttribute('href', '/app/titulo/tv/tmdb/9')
  })

  it('puts a related title in the queue', async () => {
    const extra = {
      media_type: 'game',
      source: 'igdb',
      media_id: '2',
      title: 'Abissal: Fundo',
      image: null,
      item_id: null,
      status: null,
      progress: null,
      finished_at: null,
      added_at: '2026-12-01T12:00:00Z',
      release_date: null,
      kind: 'expansion',
    }
    const { sent } = server({ info: [200, { ...INFO, seasons: [], extras: [extra], time_to_beat: { story: 600, normal: 900, complete: null } }] })
    await renderApp('/titulo/game/igdb/1')

    expect(await screen.findByText('Só a história')).toBeInTheDocument()
    expect(screen.queryByText('Completar tudo')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Quero jogar: Abissal: Fundo' }))

    expect(sent[0]).toEqual([
      'POST',
      '/api/shelfaware/v1/library/',
      { media_type: 'game', source: 'igdb', media_id: '2', status: 'Planning' },
    ])
  })

  const GAME: Title = { ...SHOW, media_type: 'game', source: 'igdb', media_id: '2', quick_action: 'hours', played_on: ['PlayStation 4'] }
  const part = (id: string, title: string, status: Title['status'] | null, release_date: string) => ({
    media_type: 'game' as const,
    source: 'igdb',
    media_id: id,
    title,
    image: null,
    item_id: null,
    status,
    progress: null,
    finished_at: null,
    release_date,
  })

  it('marks and unmarks the platforms a game was played on, with undo', async () => {
    const { sent } = server({
      data: { ...DATA, title: GAME },
      info: [200, { ...INFO, seasons: [], platforms: ['PC (Microsoft Windows)', 'PlayStation 4'] }],
    })
    await renderApp('/titulo/game/igdb/2')

    expect(await screen.findByRole('button', { name: 'Joguei em PlayStation 4' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Joguei em PC' }))

    expect(sent[0][2]).toEqual({ played_on: ['PlayStation 4', 'PC (Microsoft Windows)'] })
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(sent.at(-1)?.[2]).toEqual({ played_on: ['PlayStation 4'] }))
  })

  it('shows the franchise in one tab, with this game marked and what is done of it', async () => {
    server({
      data: { ...DATA, title: GAME },
      info: [
        200,
        {
          ...INFO,
          seasons: [],
          sequence: {
            name: 'Abissal',
            items: [
              part('1', 'Abissal', 'Completed', '2010-01-01'),
              part('2', 'Abissal II', 'In progress', '2015-01-01'),
              part('3', 'Abissal III', null, '2099-01-01'),
            ],
          },
          extras: [{ ...part('4', 'Abissal: Fundo', null, '2011-01-01'), kind: 'expansion' }],
        },
      ],
    })
    await renderApp('/titulo/game/igdb/2')

    expect((await screen.findAllByRole('tab')).map((tab) => tab.textContent)).toEqual(['Franquia', 'Detalhes'])
    // O que ainda não saiu não conta como falta.
    expect(screen.getByText('1 de 2 concluídos')).toBeInTheDocument()
    const sequence = screen.getByRole('list', { name: 'Sequência' })
    expect(within(sequence).getAllByRole('article')).toHaveLength(3)
    expect(within(sequence).getAllByRole('article')[1]).toHaveAttribute('aria-current', 'true')
    expect(within(sequence).getByText('Você está aqui')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Expansões e edições' })).getByText('Expansão')).toBeInTheDocument()
  })

  it('asks YouTube for nothing until a video is opened, and moves on to the images', async () => {
    const image = (name: string) => ({ small: `https://images.igdb.com/s/${name}.jpg`, large: `https://images.igdb.com/l/${name}.jpg`, upright: false })
    server({
      data: { ...DATA, title: GAME },
      info: [200, { ...INFO, seasons: [], gallery: { videos: [{ name: 'Trailer', youtube_id: 'abc123', kind: 'other', language: null }], pictures: [image('a'), image('b')] } }],
    })
    await renderApp('/titulo/game/igdb/2')

    expect(await screen.findByRole('tab', { name: 'Vídeos e imagens' })).toHaveAttribute('aria-selected', 'true')
    expect(document.querySelector('iframe')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Ver vídeo: Trailer' }))
    expect(screen.getByTitle('Trailer')).toHaveAttribute('src', expect.stringContaining('youtube-nocookie.com/embed/abc123'))

    await userEvent.keyboard('{ArrowRight}')

    expect(document.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('img', { name: 'Imagem 1 de 2' })).toHaveAttribute('src', 'https://images.igdb.com/l/a.jpg')
  })

  it('puts trailers first, in the language of the screen, and shows upright pictures whole', async () => {
    const video = (name: string, kind: 'trailer' | 'teaser' | 'other', language: string | null) => ({ name, youtube_id: name, kind, language })
    const videos = [
      video('Bastidores', 'other', 'pt'),
      video('Teaser', 'teaser', 'en'),
      video('Trailer original', 'trailer', 'en'),
      video('Trailer dublado', 'trailer', 'pt'),
    ]
    const cover = { small: 'https://cdn.myanimelist.net/images/anime/1.jpg', large: 'https://cdn.myanimelist.net/images/anime/1l.jpg', upright: true }
    server({
      data: { ...DATA, title: GAME },
      info: [200, { ...INFO, seasons: [], gallery: { videos, pictures: [cover] } }],
    })
    await renderApp('/titulo/game/igdb/2')

    const names = (await screen.findAllByRole('button', { name: /^Ver vídeo/ })).map((button) => button.textContent)
    expect(names).toEqual(['Trailer dublado', 'Trailer original', 'Teaser', 'Bastidores'])
    const picture = screen.getByRole('button', { name: 'Imagem 1 de 1' })
    expect(picture).toHaveClass('aspect-[2/3]')
    expect(picture.querySelector('img')).toHaveClass('object-contain')

    // O painel segue a mesma ordem.
    await userEvent.click(screen.getByRole('button', { name: 'Ver vídeo: Trailer dublado' }))
    expect(screen.getByTitle('Trailer dublado')).toHaveAttribute('src', expect.stringContaining('/embed/Trailer dublado'))
  })

  it('marks an episode of the season in progress, but not one still to air', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Marcar como visto: episódio 4' }))
    await confirmDate()

    expect(await screen.findByText('O Farol Sete: T2 E4 visto.')).toBeInTheDocument()
    expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/items/5/seasons/2/episodes/4/', NOW])
    expect(screen.queryByRole('button', { name: 'Marcar como visto: episódio 5' })).not.toBeInTheDocument()
  })

  it('unmarks or watches again a seen episode', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Visto: episódio 1. Opções' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Ver de novo' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Visto: episódio 1. Opções' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Desmarcar' }))

    expect(sent.map(([method, path]) => [method, path])).toEqual([
      ['POST', '/api/shelfaware/v1/items/5/seasons/2/episodes/1/'],
      ['DELETE', '/api/shelfaware/v1/items/5/seasons/2/episodes/1/'],
    ])
  })

  it('confirms the number before marking every released episode', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Marcar todos os que já saíram' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar 1 episódio' }))

    expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/items/5/seasons/2/watch-released/', null])
  })

  it('shows the average of a season and takes a score for it', async () => {
    const { sent } = server({ season: { ...SEASON, average: { score: 9, count: 3, of: 'episodes' } } })
    const user = userEvent.setup()
    await renderApp(`${PATH}?tab=episodes`)

    const average = await screen.findByText('9,0, média de 3 episódios')
    const slider = within(average.parentElement!).getByRole('slider', { name: 'Nota' })
    slider.focus()
    await user.keyboard('{End}{Enter}')

    await waitFor(() => expect(sent).toEqual([['PATCH', '/api/shelfaware/v1/titles/tv/tmdb/8/seasons/2/', { score: 10 }]]))
  })

  it('leads from the name of an episode to its page', async () => {
    server()
    await renderApp(`${PATH}?tab=episodes`)

    const name = await screen.findByRole('link', { name: /Capítulo 4/ })
    expect(name).toHaveAttribute('href', '/app/titulo/tv/tmdb/8/episodio/s2e4')
  })

  describe('episodes of an anime', () => {
    const anime: Title = { ...SHOW, media_type: 'anime', source: 'mal', progress: 2, next_episode: 4 }
    const open = async (title: Title | null = anime) => {
      const found = server({ data: { ...DATA, title }, info: [200, { ...INFO, seasons: [], up_next: null, episodes: 4 }] })
      await renderApp('/titulo/anime/mal/8')
      await screen.findByText('Andar 2')
      return found
    }

    it('lists them with their names, the specials below and the credit', async () => {
      await open()

      expect(screen.getByRole('heading', { name: 'Especiais' })).toBeInTheDocument()
      expect(screen.getByText('O Recreio')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Textos e imagens: TheTVDB' })).toHaveAttribute('href', ANIME_LIST.source_url)
    })

    it('marks one out of order, asking when', async () => {
      const { sent } = await open()

      await userEvent.click(screen.getByRole('button', { name: 'Marcar como visto: episódio 4' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

      expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/items/5/episodes/4/', { date: null }])
    })

    it('unmarks a seen one, and marks a special', async () => {
      const { sent } = await open()

      await userEvent.click(screen.getByRole('button', { name: 'Visto: episódio 1. Opções' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Desmarcar' }))
      await userEvent.click(screen.getByRole('button', { name: 'Marcar como visto: O Recreio' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

      expect(sent.map(([method, path]) => [method, path])).toEqual([
        ['DELETE', '/api/shelfaware/v1/items/5/episodes/1/'],
        ['POST', '/api/shelfaware/v1/items/5/specials/900/'],
      ])
    })

    it('confirms before marking every released one', async () => {
      const { sent } = await open()

      await userEvent.click(screen.getByRole('button', { name: 'Marcar todos os que já saíram' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Marcar 2 episódios' }))

      expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/items/5/episodes/watch-released/', null])
    })

    it('names the one after the highest watched on the button', async () => {
      await open()

      expect(screen.getByRole('button', { name: 'Marcar episódio 4 como visto' })).toBeInTheDocument()
    })

    it('shows them outside the library, with nothing to mark', async () => {
      await open(null)

      expect(screen.queryByRole('button', { name: /Marcar/ })).not.toBeInTheDocument()
    })
  })

  const MOVIE: Title = { ...SHOW, media_type: 'movie', status: 'Completed', quick_action: null }
  const SEEN: TitleData = {
    ...DATA,
    title: MOVIE,
    viewings: [
      { id: 3, status: 'Completed', score: 8, progress: 1, start_date: null, end_date: '2025-12-01T20:00:00-03:00', notes: '' },
    ],
  }

  it('logs a rewatch of a completed movie', async () => {
    const { sent } = server({ data: SEEN, info: [200, { ...INFO, seasons: [], up_next: null }] })
    await renderApp('/titulo/movie/tmdb/8')

    await userEvent.click(await screen.findByRole('button', { name: 'Registrar que revi' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))

    expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/items/5/viewings/', NOW])
  })

  it('asks when it was watched again, and accepts no date', async () => {
    const { sent } = server({ data: SEEN, info: [200, { ...INFO, seasons: [], up_next: null }] })
    await renderApp('/titulo/movie/tmdb/8')

    await userEvent.click(await screen.findByRole('button', { name: 'Registrar que revi' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Limpar: Data' }))
    await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))

    expect(sent[0][2]).toEqual({ date: null })
  })

  it('deletes the chosen viewing only after confirming', async () => {
    const two = { ...SEEN, viewings: [{ ...SEEN.viewings[0], id: 4 }, SEEN.viewings[0]] }
    const { sent } = server({ data: two, info: [200, { ...INFO, seasons: [] }] })
    await renderApp('/titulo/movie/tmdb/8')

    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    await userEvent.selectOptions(screen.getByLabelText('Qual vez'), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Excluir esta vez' }))
    expect(sent).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir' }))

    expect(sent).toEqual([['DELETE', '/api/shelfaware/v1/entries/movie/3/', null]])
  })

  it('does not offer to delete the only viewing', async () => {
    server({ data: SEEN, info: [200, { ...INFO, seasons: [] }] })
    await renderApp('/titulo/movie/tmdb/8')

    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }))

    expect(screen.queryByRole('button', { name: 'Excluir esta vez' })).not.toBeInTheDocument()
  })

  it('deletes a date of an episode', async () => {
    const { sent } = server()
    await renderApp(PATH)

    await userEvent.click(await screen.findByRole('button', { name: 'Visto: episódio 1. Opções' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Editar ou excluir datas' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir: 1ª vez' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir' }))

    expect(sent).toEqual([['DELETE', '/api/shelfaware/v1/episodes/101/', null]])
  })

  it('saves only what changed in a viewing, and refuses a finish before the start', async () => {
    const { sent } = server({ data: SEEN, info: [200, { ...INFO, seasons: [] }] })
    await renderApp('/titulo/movie/tmdb/8')

    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    await userEvent.type(screen.getByLabelText('Início'), '2025-12-02T10:00')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('O fim não pode ser antes do início.')
    expect(sent).toEqual([])

    await userEvent.clear(screen.getByLabelText('Início'))
    await userEvent.type(screen.getByLabelText('Anotação'), 'ótimo')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(sent).toEqual([['PATCH', '/api/shelfaware/v1/entries/movie/3/', { notes: 'ótimo' }]])
  })
})

describe('achievements of a Steam game', () => {
  const GAME: Title = { ...SHOW, media_type: 'game', source: 'igdb', media_id: '2', quick_action: 'hours' }
  const one = (name: string, more: object = {}) => ({
    name_pt: name,
    name_en: `${name} (en)`,
    description_pt: `Sobre ${name}`,
    description_en: `About ${name}`,
    hidden: false,
    unlocked: false,
    unlocked_at: null,
    icon: null,
    rarity: 40,
    ...more,
  })
  const DATA_WITH: TitleData = {
    ...DATA,
    title: GAME,
    achievements: {
      unlocked: 2,
      total: 3,
      updated_at: '2026-12-25T12:00:00-03:00',
      items: [
        one('Primeiro farol', { unlocked: true, unlocked_at: '2026-12-20T22:00:00-03:00', rarity: 2.1 }),
        one('Comum', { unlocked: true, rarity: 80 }),
        one('Segredo', { hidden: true }),
      ],
    },
  }
  const open = async (data: TitleData) => {
    server({ data, info: [200, { ...INFO, seasons: [], up_next: null }] })
    await renderApp('/titulo/game/igdb/2?tab=achievements')
  }

  it('counts them, names the rarest and says when they were read', async () => {
    await open(DATA_WITH)

    expect(await screen.findByRole('heading', { name: '2 de 3 conquistas' })).toBeInTheDocument()
    expect(screen.getByText('A mais rara que você tem: Primeiro farol (2,1% dos jogadores).')).toBeInTheDocument()
    expect(screen.getByText(/^Lidas da Steam em/)).toBeInTheDocument()
    expect(screen.getByText(/Conquistada em .* · 2,1% dos jogadores/)).toBeInTheDocument()
  })

  it('keeps a secret one to its name until asked', async () => {
    await open(DATA_WITH)

    expect(await screen.findByText('Segredo')).toBeInTheDocument()
    expect(screen.queryByText('Sobre Segredo')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar descrição' }))

    expect(screen.getByText('Sobre Segredo')).toBeInTheDocument()
  })

  it('says why a secret one has no description', async () => {
    const found = DATA_WITH.achievements!
    const items = [one('Calado', { hidden: true, description_pt: '', description_en: '' })]
    await open({ ...DATA_WITH, achievements: { ...found, items } })

    expect(await screen.findByText('Secreta: a Steam não informa a descrição.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mostrar descrição' })).not.toBeInTheDocument()
  })

  it('has no tab for a title without any', async () => {
    await open({ ...DATA_WITH, achievements: null })

    expect(await screen.findByRole('tab', { name: 'Detalhes' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Conquistas' })).not.toBeInTheDocument()
  })
})


describe('the page of an anime of several entries', () => {
  const ANIME: Title = {
    ...SHOW,
    id: 7,
    media_type: 'anime',
    source: 'mal',
    media_id: '2',
    title: 'Torre 2',
    favorite: false,
    tags: [],
  }
  const entry = (
    media_id: string,
    title: string,
    part: 'seasons' | 'films' | 'extras',
    mine: boolean,
    more: Partial<AnimeEntry> = {},
  ): AnimeEntry => ({
    media_type: 'anime',
    source: 'mal',
    media_id,
    title,
    image: null,
    item_id: mine ? Number(media_id) : null,
    status: mine ? 'Completed' : null,
    progress: mine ? 12 : null,
    finished_at: null,
    release_date: '2020-04-01',
    part,
    kind: part === 'films' ? 'movie' : 'tv',
    out: true,
    score: null,
    ...more,
  })
  const GROUP: AnimeGroup = {
    key: '1',
    name: 'Torre',
    score: 8.5,
    entries: [
      entry('1', 'Torre', 'seasons', true, { score: 9 }),
      entry('2', 'Torre 2', 'seasons', true),
      entry('3', 'Torre 3', 'seasons', false, { out: false, release_date: '2999-10' }),
      entry('7', 'Torre: O Cerco', 'films', false),
    ],
  }
  const page: TitleData = { ...DATA, title: ANIME, numbers: null, group: GROUP }
  const info: TitleInfo = {
    ...INFO,
    title: 'Torre 2',
    seasons: [],
    up_next: null,
    episodes: 12,
    // Os mesmos títulos como o provedor os liga, sem o que só o seletor tem.
    related: [entry('3', 'Torre 3', 'seasons', false), entry('50', 'Outra Torre', 'seasons', false)].map(
      (one) => Object.fromEntries(Object.entries(one).filter(([name]) => !['part', 'kind', 'out', 'score'].includes(name))) as TitleCard,
    ),
  }
  const PAGE = '/titulo/anime/mal/2'

  const open = async (data: TitleData = page) => {
    const found = server({ data, info: [200, info] })
    const app = await renderApp(PAGE)
    await screen.findByRole('heading', { level: 1 })
    return { ...found, ...app }
  }
  const parts = () => screen.getByRole('region', { name: 'Partes do anime' })

  it('shows the anime, its parts and what the library lacks', async () => {
    await open()

    expect(screen.getByRole('heading', { level: 1, name: 'Torre' })).toBeInTheDocument()
    expect(within(parts()).getByRole('tab', { name: /Temporadas\s*3/ })).toHaveAttribute('aria-selected', 'true')
    expect(within(parts()).getByRole('tab', { name: /Filmes\s*1/ })).toBeInTheDocument()
    expect(within(parts()).queryByRole('tab', { name: /Extras/ })).not.toBeInTheDocument()
    expect(within(parts()).getByRole('link', { name: 'Torre 2' }).closest('article')).toHaveAttribute('aria-current', 'true')
    expect(within(parts()).getByText('sai em out. de 2999')).toBeInTheDocument()
    expect(within(parts()).getByRole('button', { name: 'Adicionar: Torre 3' })).toBeInTheDocument()
    expect(within(parts()).getByText('8,5')).toBeInTheDocument()
  })

  it('goes to another season without adding to the history', async () => {
    const { history } = await open()
    const before = history.length

    await userEvent.click(within(parts()).getByRole('link', { name: 'Torre' }))

    await waitFor(() => expect(history.location.pathname).toBe('/app/titulo/anime/mal/1'))
    expect(history.length).toBe(before)
  })

  it('adds only the chosen entry', async () => {
    const { sent } = await open()

    await userEvent.click(within(parts()).getByRole('button', { name: 'Adicionar: Torre 3' }))

    await waitFor(() =>
      expect(sent[0]).toEqual(['POST', '/api/shelfaware/v1/library/', { media_type: 'anime', source: 'mal', media_id: '3', status: 'Planning' }]),
    )
  })

  it('separates the entry of the page, with undo', async () => {
    const { sent } = await open()

    await userEvent.click(within(parts()).getByRole('button', { name: 'Separar deste anime' }))

    await screen.findByText('“Torre 2” agora tem um card próprio.')
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await screen.findByText('Desfeito.')
    expect(sent.map(([method, path]) => [method, path])).toEqual([
      ['PUT', '/api/shelfaware/v1/items/7/group/'],
      ['POST', '/api/shelfaware/v1/items/7/group/undo/'],
    ])
    expect(sent[0][2]).toEqual({ with: null })
  })

  it('offers to take a correction back where the entry is now alone', async () => {
    const { sent } = await open({ ...page, group: null, moved: true })

    await userEvent.click(within(parts()).getByRole('button', { name: 'Voltar ao grupo original' }))

    await screen.findByText('“Torre 2” voltou ao grupo original.')
    expect(sent[0].slice(0, 2)).toEqual(['DELETE', '/api/shelfaware/v1/items/7/group/'])
    expect(within(parts()).queryByRole('button', { name: 'Separar deste anime' })).not.toBeInTheDocument()
  })

  it('has no selector for an anime of one entry', async () => {
    await open({ ...page, group: null })

    expect(screen.queryByRole('region', { name: 'Partes do anime' })).not.toBeInTheDocument()
  })

  it('leaves in "Da mesma história" only what the selector does not show', async () => {
    await open()

    await userEvent.click(await screen.findByRole('tab', { name: 'Parecidos' }))

    const related = screen.getByRole('region', { name: 'Da mesma história' })
    expect(within(related).getByRole('link', { name: 'Outra Torre' })).toBeInTheDocument()
    expect(within(related).queryByRole('link', { name: 'Torre 3' })).not.toBeInTheDocument()
  })
})
