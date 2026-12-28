import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { gridDays, visible } from '../components/calendar/calendarDays'
import { ME, mockServer, renderApp } from '../test-app'
import { parseCalendarSearch } from './calendar-search'

const title = (id: number, media_type: string, name: string) => ({
  id,
  media_type,
  source: media_type === 'anime' ? 'mal' : 'tmdb',
  media_id: String(id),
  title: name,
  image: null,
  colors: null,
  yamtrack_url: `/details/${id}`,
})

const done = (id: number, extra: object = {}) => ({
  title: id,
  amount: 1,
  minutes: 100,
  episodes: [],
  first: null,
  last: null,
  finished: true,
  score: null,
  ...extra,
})

const release = (id: number, extra: object = {}) => ({
  title: id,
  season: null as number | null,
  number: null as number | null,
  time: null,
  seen: false,
  can_mark: false,
  status: null as string | null,
  ...extra,
})

const day = (date: string, extra: { done?: object[]; releases?: object[]; added?: number[] } = {}) => ({
  date,
  done: [],
  releases: [],
  added: [],
  goals: [],
  ...extra,
})

const TITLES = [
  title(1, 'movie', 'Um filme'),
  title(2, 'tv', 'Uma série'),
  title(3, 'anime', 'Um anime'),
  title(4, 'game', 'Um jogo'),
]

const DECEMBER = [
  day('2026-12-05', {
    done: [done(1, { score: 8 }), done(4, { amount: 130, minutes: 130, finished: false })],
    releases: [release(3, { season: 1, number: 4, seen: true })],
  }),
  day('2026-12-22', {
    done: [done(2, { amount: 2, finished: false, episodes: [{ season: 2, number: 3 }, { season: 2, number: 4 }] })],
    releases: [
      release(2, { season: 2, number: 5, can_mark: true, status: 'In progress' }),
      release(3, { season: 1, number: 6, can_mark: true, status: 'In progress' }),
    ],
  }),
]

type Options = { days?: object[]; titles?: object[]; upcoming?: object[] }

function server({ days = DECEMBER, titles = TITLES, upcoming = [] }: Options = {}) {
  return mockServer((path, method, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/calendar/refresh/')) return [202]
    if (path.endsWith('/calendar/')) {
      const month = url.searchParams.get('month') ?? '2026-12'
      return [
        200,
        {
          month: `${month}-01`,
          today: '2026-12-22',
          week_start: 'sunday',
          feed_url: 'http://testserver/calendar/token.ics',
          titles,
          days: month === '2026-12' ? days : [],
        },
      ]
    }
    if (path.endsWith('/home/releases/')) {
      return [200, { results: upcoming, today: '2026-12-22', week_start: 'sunday' }]
    }
    if (method === 'POST') {
      return [200, { title: { ...title(2, 'tv', 'Uma série'), status: 'In progress' }, undo: 'x', season: 2, episode: 5 }]
    }
    return [200, {}]
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(900)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const cell = (name: RegExp) => screen.getByRole('button', { name })
const panel = (name: string) => within(screen.getByRole('region', { name }))

async function open(path = '/app/calendario') {
  const view = await renderApp(path)
  await screen.findByRole('group', { name: /^Calendário de/ })
  return view
}

describe('calendar days', () => {
  it('always draws six weeks, from the first day of the week', () => {
    const december = gridDays('2026-12', 'sunday')
    expect(december).toHaveLength(42)
    expect(december[0]).toBe('2026-11-29')
    expect(gridDays('2026-12', 'monday')[0]).toBe('2026-11-30')
  })

  it('leaves seen releases out of everything, and keeps them among the releases', () => {
    const one = day('2026-12-05', { done: [done(1)], releases: [release(3, { seen: true })] })
    expect(visible(one as never, undefined)).toMatchObject({ done: [{ title: 1 }], releases: [] })
    expect(visible(one as never, 'lancamentos')).toMatchObject({ done: [], releases: [{ title: 3 }] })
    expect(visible(one as never, 'vi')).toMatchObject({ releases: [] })
  })

  it('ignores what does not make sense in the address', () => {
    expect(parseCalendarSearch({ mes: '2026-13', mostrar: 'x', dia: 'ontem' })).toEqual({
      mes: undefined,
      vista: undefined,
      mostrar: undefined,
      dia: undefined,
    })
  })
})

describe('calendar', () => {
  it('names what is on each day and opens today', async () => {
    server()
    await open()

    expect(cell(/, 5 de dezembro: Um filme; Um jogo$/)).toBeInTheDocument()
    expect(cell(/, 22 de dezembro: Uma série; Uma série \(lançamento\); Um anime \(lançamento\)$/)).toHaveAttribute(
      'aria-current',
      'date',
    )

    const today = panel('Hoje, 22 de dezembro')
    expect(today.getByText('Temporada 2 · Episódios 3–4')).toBeInTheDocument()
    expect(today.getByText('Temporada 2 · Episódio 5')).toBeInTheDocument()
    expect(today.getAllByRole('button', { name: /^Marcar como assistido/ })).toHaveLength(2)
    expect(screen.getByText('2 lançamentos deste mês que você ainda não viu')).toBeInTheDocument()
  })

  it('shows the duration, the score and the hours of a chosen day', async () => {
    server()
    const { history } = await open()

    await userEvent.click(cell(/, 5 de dezembro/))

    const chosen = panel('Sábado, 5 de dezembro')
    expect(chosen.getByText('1 h 40 min')).toBeInTheDocument()
    expect(chosen.getByText('Nota 8,0')).toBeInTheDocument()
    expect(chosen.getByText('Jogado')).toBeInTheDocument()
    expect(chosen.getByText('3 h 50 min')).toBeInTheDocument()
    expect(chosen.getByRole('link', { name: 'Um filme' })).toHaveAttribute('href', '/app/titulo/movie/tmdb/1')
    expect(history.location.search).toContain('dia=2026-12-05')
  })

  it('filters what the month shows', async () => {
    server()
    const { history } = await open()

    await userEvent.click(screen.getByRole('button', { name: 'Lançamentos' }))
    expect(cell(/, 5 de dezembro: Um anime$/)).toBeInTheDocument()
    expect(history.location.search).toContain('mostrar=lancamentos')

    await userEvent.click(screen.getByRole('button', { name: 'O que vi' }))
    expect(cell(/, 22 de dezembro: Uma série$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Marcar como assistido/ })).not.toBeInTheDocument()
  })

  it('draws dots and names the colours when the grid is narrow', async () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360)
    server()
    await open()

    expect(cell(/, 22 de dezembro/).querySelectorAll('img, [data-unseen]')).toHaveLength(2)
    expect(screen.getByText('ainda não visto')).toBeInTheDocument()
    expect(screen.queryByText('Lançamento ainda não visto')).not.toBeInTheDocument()
  })

  it('shows two covers and the rest as a number', async () => {
    const titles = [1, 2, 3, 4, 5].map((id) => title(id, 'movie', `Filme ${id}`))
    server({ titles, days: [day('2026-12-02', { done: titles.map(({ id }) => done(id)) })] })
    await open()

    const full = cell(/, 2 de dezembro: Filme 1; Filme 2; Filme 3; e mais 2$/)
    expect(within(full).getByText('+3')).toBeInTheDocument()
  })

  it('opens a day with hundreds of films ten at a time', async () => {
    const titles = Array.from({ length: 30 }, (_, index) => title(index + 1, 'movie', `Filme ${index + 1}`))
    server({ titles, days: [day('2026-12-22', { done: titles.map(({ id }) => done(id)) })] })
    await open()

    const today = panel('Hoje, 22 de dezembro')
    expect(today.getAllByRole('listitem')).toHaveLength(10)
    await userEvent.click(today.getByRole('button', { name: 'Ver todos (30)' }))
    expect(today.getAllByRole('listitem')).toHaveLength(30)
  })

  it('records the episode of a series and the progress of an anime', async () => {
    const calls = server()
    await open()

    const today = panel('Hoje, 22 de dezembro')
    await userEvent.click(
      today.getByRole('button', { name: 'Marcar como assistido: Uma série, Temporada 2 · Episódio 5' }),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))
    expect(await screen.findByText('Uma série: T2 E5 visto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument()
    expect(calls).toContain('POST /api/shelfaware/v1/items/2/seasons/2/episodes/5/')

    await userEvent.click(today.getByRole('button', { name: 'Marcar como assistido: Um anime, Episódio 6' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))
    await waitFor(() => expect(calls).toContain('POST /api/shelfaware/v1/items/3/progress/'))
    // O mês é pedido de novo: o lançamento passa a ser visto.
    await waitFor(() => expect(calls.filter((call) => call.startsWith('GET /api/shelfaware/v1/calendar/')).length).toBeGreaterThan(1))
  })

  it('walks the months and comes back to today', async () => {
    const calls = server()
    const { history } = await open()

    await userEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await screen.findByRole('group', { name: 'Calendário de Novembro de 2026' })
    expect(calls).toContain('GET /api/shelfaware/v1/calendar/?month=2026-11')
    expect(panel('Domingo, 1 de novembro').getByText('Nada registrado neste dia')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Hoje' }))
    await screen.findByRole('group', { name: 'Calendário de Dezembro de 2026' })
    expect(history.location.search).toBe('')
  })

  it('takes the next releases to their month', async () => {
    const upcoming = [
      { title: { ...title(2, 'tv', 'Uma série'), status: 'In progress' }, date: '2027-01-03', time: null, season: 2, number: 6 },
    ]
    server({ upcoming })
    const { history } = await open()

    await userEvent.click(await screen.findByRole('button', { name: /Uma série.*Em 12 dias/ }))

    await screen.findByRole('group', { name: 'Calendário de Janeiro de 2027' })
    expect(history.location.search).toContain('mes=2027-01')
    expect(panel('Domingo, 3 de janeiro de 2027').getByText('Nada previsto para este dia')).toBeInTheDocument()
  })

  it('refreshes the releases and gives the feed address', async () => {
    const calls = server()
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Atualizar lançamentos' }))
    expect(await screen.findByText('Atualização pedida. Ela leva algum tempo.')).toBeInTheDocument()
    expect(calls).toContain('POST /api/shelfaware/v1/calendar/refresh/')

    await userEvent.click(screen.getByRole('button', { name: 'Assinar no seu calendário' }))
    const field = screen.getByRole('textbox', { name: 'Link do calendário' })
    expect(field).toHaveValue('http://testserver/calendar/token.ics')
  })
})

describe('journal', () => {
  const added = (ids: number[]) => ids.map((id) => title(id, 'movie', `Filme ${id}`))

  it('lists the days with something, newest first, with their time', async () => {
    server({
      days: [
        ...DECEMBER,
        day('2026-12-21', { done: [done(1)], added: [4] }),
      ].sort((a, b) => a.date.localeCompare(b.date)),
    })
    const { history } = await open()

    await userEvent.click(screen.getByRole('button', { name: 'Diário' }))

    expect(history.location.search).toContain('vista=diario')
    const days = await screen.findAllByRole('region', { name: /de dezembro$/ })
    expect(days.map((one) => one.getAttribute('aria-label'))).toEqual([
      'Terça-feira, 22 de dezembro',
      'Segunda-feira, 21 de dezembro',
      'Sábado, 5 de dezembro',
    ])
    expect(within(days[0]).getByRole('heading', { name: 'Hoje' })).toBeInTheDocument()
    expect(within(days[1]).getByRole('heading', { name: 'Ontem' })).toBeInTheDocument()
    expect(within(days[1]).getByText('Entrou nos desejados')).toBeInTheDocument()
    expect(within(days[2]).getByText('3 h 50 min')).toBeInTheDocument()
  })

  it('keeps additions out of the filters', async () => {
    server({ days: [day('2026-12-21', { done: [done(1)], added: [4] })] })
    await renderApp('/app/calendario?vista=diario&mostrar=vi')

    expect(await screen.findByRole('link', { name: 'Um filme' })).toBeInTheDocument()
    expect(screen.queryByText('Entrou nos desejados')).not.toBeInTheDocument()
  })

  it('groups many additions in one line that opens them', async () => {
    const titles = added([1, 2, 3, 4, 5, 6])
    server({ titles, days: [day('2026-12-21', { added: titles.map(({ id }) => id) })] })
    await renderApp('/app/calendario?vista=diario')

    const line = await screen.findByRole('button', { name: '6 títulos entraram nos desejados' })
    expect(screen.queryByRole('link', { name: 'Filme 6' })).not.toBeInTheDocument()
    await userEvent.click(line)
    expect(screen.getByRole('link', { name: 'Filme 6' })).toBeInTheDocument()
  })

  it('says when the month has nothing', async () => {
    server({ days: [] })
    await renderApp('/app/calendario?vista=diario')

    expect(await screen.findByText('Nada em Dezembro de 2026.')).toBeInTheDocument()
  })

  it('takes the old journal address, and the menu no longer lists it', async () => {
    server()
    const { history } = await renderApp('/app/diario')

    await screen.findByRole('heading', { name: 'Calendário' })
    expect(history.location.pathname).toBe('/app/calendario')
    expect(history.location.search).toContain('vista=diario')
    expect(screen.queryByRole('link', { name: 'Diário' })).not.toBeInTheDocument()
  })
})
