import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { genreName } from '../components/dashboard/genreNames'
import { levelOf, weeksOf } from '../components/dashboard/habitDays'
import { axisStep, change } from '../components/dashboard/numbers'
import { ME, mockServer, renderApp } from '../test-app'
import { parseDashboardSearch } from './dashboard-search'

const title = (id: number, name: string, score: number) => ({
  id,
  media_type: 'movie',
  source: 'tmdb',
  media_id: String(id),
  title: name,
  image: null,
  colors: null,
  yamtrack_url: `/details/${id}`,
  score,
})

const run = (length: number, start: string | null = null, end: string | null = null) => ({ length, start, end })

function numbers(period: string, extra: object = {}) {
  const year = period === 'all' ? '2026' : period
  return {
    period,
    today: '2026-12-22',
    week_start: 'sunday',
    years: [2026, 2025, 2024, 2020],
    empty: false,
    minutes: 6000,
    media_minutes: [
      { media_type: 'movie', minutes: 1200 },
      { media_type: 'game', minutes: 4800 },
    ],
    previous_minutes: period === '2026' ? 5000 : null,
    undated_minutes: period === 'all' ? 1200 : 0,
    missing: 2,
    chart:
      period === 'all'
        ? [
            { key: '2025', parts: [{ media_type: 'game', minutes: 1800 }] },
            { key: '2026', parts: [{ media_type: 'movie', minutes: 3000 }] },
          ]
        : Array.from({ length: 12 }, (_, index) => ({
            key: `${year}-${String(index + 1).padStart(2, '0')}`,
            parts:
              index === 2
                ? [
                    { media_type: 'movie', minutes: 1200 },
                    { media_type: 'game', minutes: 4800 },
                  ]
                : [],
          })),
    counts: {
      movies: 12,
      episodes: 30,
      games_finished: 1,
      games_played: 3,
      series_finished: 0,
      anime_finished: 0,
      days: 9,
      chapters: 0,
      issues: 0,
      pages: 0,
      plays: 0,
    },
    best: [title(1, 'Um filme', 9.5)],
    habit: {
      year: Number(year),
      end: '2026-12-22',
      days: [{ date: '2026-03-02', minutes: 100 }],
      elapsed: 356,
      current: run(0),
      longest: run(3, '2026-03-01', '2026-03-03'),
      last_length: 20,
      weekdays: [100, 0, 0, 0, 0, 0, 30],
    },
    genres: [{ media_type: 'movie', genres: [{ name: 'Science Fiction', count: 4 }] }],
    genres_missing: 1,
    ratings: {
      average: 8.1,
      count: 3,
      scores: Array.from({ length: 10 }, (_, index) => ({ score: index + 1, count: index + 1 === 8 ? 3 : 0 })),
    },
    ...extra,
  }
}

const LIBRARY = {
  media: [
    {
      media_type: 'movie',
      statuses: [
        { status: 'Completed', count: 10 },
        { status: 'In progress', count: 0 },
        { status: 'Planning', count: 4 },
        { status: 'Paused', count: 0 },
        { status: 'Dropped', count: 1 },
      ],
    },
  ],
  backlog: { planned: 4, known: 3, minutes: 6000 },
}

function server(extra: object = {}) {
  return mockServer((path, _, url) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/dashboard/library/')) return [200, LIBRARY]
    if (path.endsWith('/dashboard/scores/')) return [200, { total: 3, results: [title(2, 'Nota oito', 8)] }]
    if (path.endsWith('/dashboard/')) return [200, numbers(url.searchParams.get('period') ?? '2026', extra)]
    return [200, { results: [], total: 0, library_total: 0, next_offset: null, outside_list: null }]
  })
}

const region = async (name: string) => within(await screen.findByRole('region', { name }))

describe('o endereço', () => {
  it('só aceita um ano ou "tudo"', () => {
    expect(parseDashboardSearch({ periodo: 2025 })).toEqual({ periodo: 2025 })
    expect(parseDashboardSearch({ periodo: 'tudo' })).toEqual({ periodo: 'tudo' })
    expect(parseDashboardSearch({ periodo: 'ontem' })).toEqual({ periodo: undefined })
    expect(parseDashboardSearch({ periodo: 3 })).toEqual({ periodo: undefined })
  })
})

describe('as contas', () => {
  it('escolhe o passo do eixo e a mudança em %', () => {
    expect(axisStep(6000)).toBe(50)
    expect(axisStep(0)).toBe(1)
    expect(change(6000, 5000)).toBe(20)
    expect(change(6000, 0)).toBeNull()
    expect(change(6000, null)).toBeNull()
  })

  it('sombreia os dias e começa a semana onde o usuário começa', () => {
    expect([undefined, 0, 60, 120, 240, 241].map(levelOf)).toEqual([0, 1, 1, 2, 3, 4])
    const [first] = weeksOf(2026, '2026-12-22', 'sunday')
    // 1º de janeiro de 2026 é uma quinta.
    expect(first.days).toEqual([null, null, null, null, '2026-01-01', '2026-01-02', '2026-01-03'])
    expect(first.month).toBe('2026-01')
  })

  it('traduz os gêneros conhecidos e deixa os outros como vieram', () => {
    expect(genreName('Science Fiction', 'pt-BR')).toBe('Ficção científica')
    expect(genreName('Science Fiction', 'en')).toBe('Science Fiction')
    expect(genreName('Cyberpunk', 'pt-BR')).toBe('Cyberpunk')
    expect(genreName('constructor', 'pt-BR')).toBe('constructor')
  })
})

describe('Dashboard', () => {
  it('mostra a retrospectiva do ano corrente', async () => {
    server()
    await renderApp('/app/dashboard')

    const review = await region('Sua retrospectiva de 2026')
    expect(review.getByText('100')).toBeInTheDocument()
    expect(review.getByText('+20% em relação ao mesmo período de 2025')).toBeInTheDocument()
    expect(review.getByText(/Jogos foram o que mais tomou seu tempo/)).toHaveTextContent('O mês mais cheio foi março.')
    expect(review.getByText('filmes')).toBeInTheDocument()
    expect(review.getByText('jogo terminado')).toBeInTheDocument()
    // Zero não aparece.
    expect(review.queryByText('capítulos')).not.toBeInTheDocument()
    expect(review.getByText('2 sem duração conhecida, fora das horas.')).toBeInTheDocument()
  })

  it('lê uma coluna do gráfico e mostra a mesma coisa em tabela', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/app/dashboard')
    const review = await region('Sua retrospectiva de 2026')

    await user.click(review.getByRole('button', { name: /^Março: 100 h/ }))
    expect(review.getByText(/^Março: 100 h — Filmes 20 h, Jogos 80 h$/)).toBeInTheDocument()

    await user.click(review.getByRole('button', { name: 'Ver como tabela' }))
    const row = review.getByRole('row', { name: /Março/ })
    expect(row).toHaveTextContent('20 h80 h100 h')
  })

  it('troca de período pelo endereço, com os anos antigos num menu', async () => {
    const calls = server()
    const user = userEvent.setup()
    const { history } = await renderApp('/app/dashboard')
    await screen.findByRole('region', { name: 'Sua retrospectiva de 2026' })

    await user.click(screen.getByRole('button', { name: 'Tudo' }))
    const review = await region('Tudo o que você registrou')
    expect(history.location.search).toContain('periodo=tudo')
    expect(review.getByText('20 h não têm data e ficam fora do gráfico.')).toBeInTheDocument()
    // O que não tem data conta para dizer a mídia, mesmo fora do gráfico.
    expect(review.getByText(/Jogos foram o que mais tomou seu tempo \(80 h\)/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Os melhores de sempre' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mais anos' }))
    await user.click(await screen.findByRole('menuitemradio', { name: '2020' }))
    await screen.findByRole('region', { name: 'Sua retrospectiva de 2020' })
    expect(history.location.search).toContain('periodo=2020')
    expect(calls.some((call) => call.includes('/dashboard/?period=2020'))).toBe(true)

    // O ano corrente deixa o endereço limpo.
    await user.click(screen.getByRole('button', { name: '2026' }))
    await waitFor(() => expect(history.location.search).toBe(''))
  })

  it('mostra hábito, gêneros e os melhores', async () => {
    server()
    await renderApp('/app/dashboard')

    const habit = await region('Hábito em 2026')
    expect(habit.getByText('0 dias')).toBeInTheDocument()
    expect(habit.getByText('a última foi de 20 dias')).toBeInTheDocument()
    expect(habit.getByText('1 de 356')).toBeInTheDocument()
    expect(habit.getByText('Segunda-feira')).toBeInTheDocument()
    expect(habit.getByRole('button', { name: '2 de março: 1 h 40 min' })).toHaveAttribute('data-level', '2')

    const genres = await region('Gêneros')
    expect(genres.getByText('Ficção científica')).toBeInTheDocument()
    expect(genres.getByText('1 título sem gênero guardado fica de fora.')).toBeInTheDocument()

    const best = await region('Os melhores de 2026')
    expect(best.getByRole('link', { name: 'Um filme, nota 9,5' })).toHaveAttribute('href', '/app/titulo/movie/tmdb/1')
  })

  it('abre os títulos de uma nota', async () => {
    const calls = server()
    const user = userEvent.setup()
    await renderApp('/app/dashboard')
    const ratings = await region('Minhas notas')
    expect(ratings.getByText('média de 3 notas')).toBeInTheDocument()
    expect(calls.some((call) => call.includes('/dashboard/scores/'))).toBe(false)

    await user.click(ratings.getByRole('button', { name: 'Nota 8: 3 títulos' }))

    expect(await ratings.findByRole('link', { name: 'Nota oito, nota 8,0' })).toBeInTheDocument()
    expect(ratings.getByText('Mostrando 1 de 3.')).toBeInTheDocument()
    expect(calls.some((call) => call.includes('/dashboard/scores/?score=8'))).toBe(true)
  })

  it('mostra a situação de hoje e abre a Biblioteca filtrada', async () => {
    server()
    const user = userEvent.setup()
    const { history } = await renderApp('/app/dashboard')
    const library = await region('Situação da biblioteca')
    expect(library.getByText('como está hoje')).toBeInTheDocument()
    expect(await library.findByText('cerca de 100 horas')).toBeInTheDocument()
    expect(library.getByText(/Conta 3 dos 4/)).toBeInTheDocument()

    await user.click(library.getByRole('link', { name: 'Quero assistir' }))

    await waitFor(() => expect(history.location.pathname).toBe('/app/biblioteca'))
    expect(decodeURIComponent(history.location.search)).toContain('"Planning"')
  })

  it('diz que não há nada e mantém os controles', async () => {
    server({ empty: true })
    await renderApp('/app/dashboard')

    expect(await screen.findByText('Nada dessa mídia neste período.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tudo' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Minhas notas' })).not.toBeInTheDocument()
  })

  it('sem horas com data não desenha um gráfico vazio', async () => {
    server({ chart: [{ key: '2026', parts: [] }] })
    await renderApp('/app/dashboard?periodo=2019')
    const review = await region('Sua retrospectiva de 2019')

    expect(review.getByText('Não há horas com data para o gráfico.')).toBeInTheDocument()
    expect(review.queryByRole('button', { name: 'Ver como tabela' })).not.toBeInTheDocument()
    // O ano pedido aparece escolhido, mesmo fora da lista dos que têm registro.
    expect(screen.getByRole('button', { name: '2019' })).toBeInTheDocument()
  })

  it('uma parte que falha não leva a outra', async () => {
    mockServer((path) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/dashboard/library/')) return [200, LIBRARY]
      return [500, {}]
    })
    await renderApp('/app/dashboard')

    expect(await screen.findByText('Não foi possível carregar os números.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Situação da biblioteca' })).toBeInTheDocument()
  })
})
