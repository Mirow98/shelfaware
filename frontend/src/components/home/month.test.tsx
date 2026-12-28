import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockServer, ME, renderApp } from '../../test-app'
import { percentages, shiftMonth } from './month'

type Part = [string, number, number]

const numbers = (days: [number, Part[]][], score: number | null = null, missing = 0) => ({
  score,
  missing,
  days: days.map(([day, parts]) => ({
    day,
    parts: parts.map(([media_type, amount, minutes]) => ({ media_type, amount, minutes })),
  })),
})

const DECEMBER = numbers(
  [
    [3, [['movie', 2, 180]]],
    [5, [['tv', 1, 60], ['game', 180, 180], ['book', 40, 0]]],
    [9, [['movie', 1, 0]]],
  ],
  8.5,
  1,
)
const NOVEMBER = numbers([[1, [['movie', 4, 400], ['game', 90, 90]]]], 7)

const asked: string[] = []

function server({ fails = false, types = ['movie', 'tv', 'game', 'book'] } = {}) {
  asked.length = 0
  return mockServer((path, _method, url) => {
    if (path.endsWith('/me/')) return [200, { ...ME, media_types: [...ME.media_types, 'book'] }]
    if (path.endsWith('/sync/pending/')) return [200, { count: 0 }]
    if (path.endsWith('/home/layout/')) {
      return [200, { sections: [{ id: 'month', name: null }], available: [], media_types: types }]
    }
    if (fails) return [500]
    const month = url.searchParams.get('month') ?? '2026-12'
    asked.push(`${month} ${url.searchParams.get('media') ?? 'all'}`)
    const media = url.searchParams.get('media')
    const only = (from: typeof DECEMBER) =>
      media
        ? { ...from, days: from.days.map((day) => ({ ...day, parts: day.parts.filter((part) => part.media_type === media) })).filter((day) => day.parts.length) }
        : from
    return [
      200,
      {
        month: `${month}-01`,
        today: '2026-12-23',
        current: month === '2026-12' ? only(DECEMBER) : numbers([]),
        previous: month === '2026-12' ? only(NOVEMBER) : numbers([]),
      },
    ]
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

const number = async (name: RegExp) => screen.findByRole('button', { name })
const bars = async () => within(await screen.findByRole('group', { name: /^Tempo por dia em/ })).getAllByRole('button')

describe('Seu mês', () => {
  it('adds up each media, compares with the month before and says what is left out', async () => {
    server()
    await renderApp('/')

    expect(await number(/^3 filmes/)).toHaveTextContent('43% do tempo')
    expect(await number(/^3 filmes/)).toHaveTextContent('4 em novembro')
    expect(await number(/^3 h jogadas/)).toHaveTextContent('43% do tempo')
    expect(await number(/^3 h jogadas/)).toHaveTextContent('1 h em novembro')
    expect(await number(/^1 ep\. de série/)).toHaveTextContent('14% do tempo')
    expect(screen.getByText('Nota média 8,5')).toBeInTheDocument()
    expect(screen.getByText(/7,0 em novembro/)).toBeInTheDocument()
    expect(screen.getByText('Também: 40 páginas · 1 sem duração, fora do tempo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir dashboard' })).toHaveAttribute('href', '/app/dashboard')
  })

  it('reads each day as text, by keyboard too', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/')

    const days = await bars()
    expect(days).toHaveLength(31)
    expect(days[4]).toHaveAccessibleName('5 de dez.: Séries 1 h (25%), Jogos 3 h (75%), 40 páginas')
    expect(days[8]).toHaveAccessibleName('9 de dez.: Filmes (sem duração)')
    expect(days[9]).toHaveAccessibleName('10 de dez.: nada registrado')
    expect(days[30]).toHaveAccessibleName('31 de dez.: ainda não chegou')
    expect(screen.getByText('maior dia: 4 h')).toBeInTheDocument()
    // Uma barra só no caminho do Tab: a de hoje.
    expect(days.filter((day) => day.tabIndex === 0)).toEqual([days[22]])

    days[4].focus()
    expect(await screen.findByText(days[4].getAttribute('aria-label')!)).toBeVisible()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(days[2]).toHaveFocus()
    await user.keyboard('{End}')
    expect(days[30]).toHaveFocus()
  })

  it('opens the pressed day in the calendar', async () => {
    server()
    const { history } = await renderApp('/')

    await userEvent.click((await bars())[4])

    expect(history.location.pathname).toBe('/app/calendario')
    expect(history.location.search).toBe('?dia=2026-12-05')
  })

  it('only reads the day on touch, and what is read opens it', async () => {
    server()
    const { history } = await renderApp('/')
    const day = (await bars())[4]

    await userEvent.pointer({ keys: '[TouchA]', target: day })

    expect(history.location.pathname).not.toBe('/app/calendario')
    // O jsdom não mede a tela: o foco diz qual dia foi tocado.
    fireEvent.focus(day)
    expect(await screen.findByRole('link', { name: /^5 de dez/ })).toHaveAttribute('href', '/app/calendario?dia=2026-12-05')
  })

  it('highlights a media in the chart and puts it back', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/')

    await user.click(await number(/^3 h jogadas/))

    expect(await number(/^3 h jogadas/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Tempo por dia: jogos em destaque')).toBeInTheDocument()
    expect(screen.getByText('3 h no mês')).toBeInTheDocument()
    const fifth = (await bars())[4]
    expect(fifth.firstElementChild).toHaveAttribute('data-media', 'game')

    await user.click(await number(/^3 h jogadas/))
    expect(screen.getByText('Tempo por dia, por mídia')).toBeInTheDocument()
    expect((await bars())[4].firstElementChild).toHaveAttribute('data-media', 'tv')
  })

  it('moves between months, never past the current one', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/')

    expect(await screen.findByRole('button', { name: 'Próximo mês' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))

    expect(await screen.findByText('Nada registrado em Novembro de 2026.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Novembro de 2026: escolher mês' }))
    const picker = screen.getByRole('dialog', { name: 'Escolher mês' })
    expect(within(picker).getByRole('button', { name: 'Novembro de 2026' })).toHaveFocus()
    expect(within(picker).getByRole('button', { name: 'Próximo ano' })).toBeDisabled()
    await user.click(within(picker).getByRole('button', { name: 'Ano anterior' }))
    await user.click(within(picker).getByRole('button', { name: 'Março de 2025' }))

    await waitFor(() => expect(asked).toContain('2025-03 all'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mês atual' }))
    expect(await number(/^3 filmes/)).toBeInTheDocument()
  })

  it('closes the picker with Escape and gives the focus back', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/')

    const trigger = await screen.findByRole('button', { name: 'Dezembro de 2026: escolher mês' })
    await user.click(trigger)
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // E saindo pelo Tab ele também se fecha.
    await user.click(trigger)
    screen.getByRole('link', { name: 'Abrir dashboard' }).focus()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows other numbers for one media only', async () => {
    server()
    localStorage.setItem('shelfaware.media', 'game')
    await renderApp('/')

    const list = await screen.findByRole('list', { name: 'Números do mês' })
    await waitFor(() => expect(asked).toEqual(['2026-12 game']))
    expect(list).toHaveTextContent('3 h jogadas1 h em novembro')
    expect(list).toHaveTextContent('1 dia jogando1 em novembro')
    expect(list).toHaveTextContent('3 h no maior dia1 h 30 min em novembro')
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps media without time out of the chart', async () => {
    server()
    localStorage.setItem('shelfaware.media', 'book')
    await renderApp('/')

    expect(await screen.findByText('Livros não entram no gráfico de tempo.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Números do mês' })).toHaveTextContent('40 páginas')
  })

  it('says when it cannot load and tries again', async () => {
    server({ fails: true })
    await renderApp('/')

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o mês.')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})

describe('contas do mês', () => {
  it('closes the percentages at 100', () => {
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33])
    expect(percentages([0, 0])).toEqual([0, 0])
  })

  it('steps over the year', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
  })
})
