import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockServer, ME, renderApp } from '../../test-app'
import { daysBetween, fourWeeks, dayKey } from './releaseDays'

const release = (id: number, name: string, date: string, extra: object = {}) => ({
  title: {
    id,
    media_type: 'anime',
    title: name,
    image: null,
    status: 'In progress',
    score: null,
    progress: 0,
    finished_at: null,
    added_at: '2026-12-01T12:00:00Z',
    quick_action: null,
    source: 'mal',
    media_id: String(id),
    yamtrack_url: `/details/${id}`,
    colors: null,
    favorite: false,
    tags: [],
    played_on: [],
  },
  date,
  time: null,
  season: null,
  number: 6,
  ...extra,
})

function server(results: object[], fails = false) {
  return mockServer((path) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/home/layout/')) return [200, { sections: [{ id: 'releases', name: null }], available: [], media_types: ['anime'] }]
    if (fails) return [500]
    // 23 de dezembro de 2026 é uma quarta-feira.
    return [200, { results, today: '2026-12-23', week_start: 'sunday' }]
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

const panel = () => screen.getByRole('article')

describe('coming soon', () => {
  it('counts four weeks from the start of this one', () => {
    const days = fourWeeks('2026-12-23', 'sunday').map(dayKey)
    expect([days[0], days[27]]).toEqual(['2026-12-20', '2027-01-16'])
    expect(dayKey(fourWeeks('2026-12-20', 'monday')[0])).toBe('2026-12-14')
    expect(daysBetween('2026-12-23', '2027-01-01')).toBe(9)
  })

  it('shows the next release and changes to the day pressed', async () => {
    server([release(1, 'Primeiro', '2026-12-27'), release(2, 'Segundo', '2026-12-29')])
    await renderApp('/')

    expect(await screen.findByRole('article')).toHaveTextContent('Episódio 6')
    expect(panel()).toHaveTextContent('Primeiro')
    expect(panel()).toHaveTextContent('domingo, 27 de dezembro')
    expect(panel()).toHaveTextContent('Em 4 dias')
    expect(within(panel()).getByRole('link', { name: 'Abrir página de Primeiro' })).toHaveAttribute(
      'href',
      '/app/titulo/anime/mal/1',
    )

    await userEvent.click(screen.getByRole('button', { name: '29 de dezembro: Segundo' }))

    expect(panel()).toHaveTextContent('Segundo')
    expect(screen.getByRole('button', { name: '29 de dezembro: Segundo' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('has no books when there is only one release', async () => {
    server([release(1, 'Só um', '2027-06-30')])
    await renderApp('/')

    expect(await screen.findByRole('article')).toHaveTextContent('Só um')
    expect(screen.queryByRole('button', { name: /^Mostrar/ })).not.toBeInTheDocument()
  })

  it('goes through the releases of one day, and keeps the far ones among the books', async () => {
    server([
      release(1, 'Um', '2026-12-27'),
      release(2, 'Dois', '2026-12-27'),
      release(3, 'Longe', '2027-06-01', { number: null }),
    ])
    await renderApp('/')

    const day = await screen.findByRole('button', { name: '27 de dezembro: Um, Dois' })
    await userEvent.click(day)
    expect(panel()).toHaveTextContent('Dois')
    await userEvent.click(day)
    expect(panel()).toHaveTextContent('Um')

    expect(screen.queryByRole('button', { name: /junho/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar Longe' }))
    expect(panel()).toHaveTextContent('Lançamento')
    // De outro ano: o ano aparece.
    expect(panel()).toHaveTextContent('1 de junho de 2027')
  })

  it('says when nothing has a date and offers the calendar', async () => {
    server([])
    await renderApp('/')

    expect(await screen.findByText('Nenhum lançamento com data marcada.')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Abrir calendário' })).toHaveLength(2)
  })

  it('can fail and be tried again', async () => {
    server([], true)
    await renderApp('/')

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os lançamentos.')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
