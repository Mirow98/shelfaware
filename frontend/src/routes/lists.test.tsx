import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ME, mockServer, renderApp } from '../test-app'

const TODAY = '2026-12-27'

const title = (id: number, name: string, extra: object = {}) => ({
  id,
  media_type: 'movie',
  source: 'tmdb',
  media_id: String(id),
  title: name,
  image: null,
  colors: null,
  yamtrack_url: `/details/tmdb/movie/${id}/x`,
  season_number: null,
  episode_number: null,
  ...extra,
})

const item = (id: number, name: string, extra: object = {}) =>
  title(id, name, {
    in_library: true,
    status: 'Planning',
    done: false,
    done_on: null,
    in_period: false,
    counted: false,
    finished_before: false,
    finished_before_on: null,
    minutes: 100,
    minutes_left: 100,
    unreleased: false,
    release_date: '',
    ends_late: false,
    ...extra,
  })

const card = (id: number, name: string, extra: object = {}) => ({
  id,
  name,
  description: '',
  owner: 'ana',
  is_owner: true,
  collaborators: [],
  favorite: false,
  automatic: false,
  rules: null,
  front_mode: 'first',
  goal: null,
  closed: false,
  total: 2,
  waiting: 0,
  waiting_within: 0,
  done: 0,
  done_in_period: 0,
  minutes_left: 200,
  without_time: 0,
  media_types: ['movie'],
  front: [title(1, 'Um'), title(2, 'Dois')],
  front_total: 2,
  last_added: '2026-12-20T10:00:00Z',
  ...extra,
})

const goal = { start: '2026-12-01', end: '2027-01-31', count_before: false }

const detail = (extra: object = {}) => ({
  ...card(7, 'Feriado', { goal, total: 3, done: 1, done_in_period: 1 }),
  today: TODAY,
  sections: [
    {
      id: null,
      name: '',
      items: [
        item(1, 'Um', { done: true, done_on: '2026-12-03', in_period: true, minutes_left: 0 }),
        item(2, 'Dois', { finished_before: true, finished_before_on: '2024-05-01' }),
        item(3, 'Três'),
      ],
    },
  ],
  ...extra,
})

type Extra = { results?: object[]; list?: object }

/** O servidor das listas, guardando o que foi enviado. */
function server({ results = [], list = detail() }: Extra = {}) {
  const sent: [string, unknown][] = []
  const calls = mockServer((path, method, _url, body) => {
    if (method !== 'GET') sent.push([`${method} ${path}`, body ? JSON.parse(body) : null])
    if (path.endsWith('/me/')) return [200, ME]
    if (path === '/api/shelfaware/v1/lists/' && method === 'POST') return [201, { id: 7 }]
    if (path === '/api/shelfaware/v1/lists/') return [200, { today: TODAY, results }]
    if (path === '/api/shelfaware/v1/lists/7/' && method === 'GET') return [200, list]
    if (path === '/api/shelfaware/v1/lists/9/') return [404, { detail: 'Not found.' }]
    if (path === '/api/shelfaware/v1/home/layout/') {
      return [200, { sections: [{ id: 'goals', name: null }], available: [], media_types: ['movie'] }]
    }
    // Mudar um título responde com ele.
    if (method === 'PATCH') return [200, {}]
    if (method !== 'GET') return [204]
    return [200, { results: [], total: 0, next_offset: null }]
  })
  return { sent, calls }
}

describe('lists', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('puts the goals first and keeps the closed ones apart', async () => {
    server({
      results: [
        card(1, 'Meta aberta', { goal, done: 1, done_in_period: 1 }),
        card(2, 'Meta antiga', { goal: { ...goal, start: '2026-10-01', end: '2026-10-31' }, closed: true }),
        card(3, 'Queridas', { favorite: true }),
        card(4, 'Sozinha', { automatic: true, rules: { media: 'movie' } }),
      ],
    })
    const user = userEvent.setup()
    await renderApp('/app/listas')

    const goals = await screen.findByRole('region', { name: 'Metas' })
    expect(within(goals).getByRole('link', { name: 'Meta aberta' })).toHaveAttribute('href', '/app/listas/1')
    expect(within(goals).getByText('Até 31 de janeiro de 2027, faltam 35 dias')).toBeInTheDocument()
    expect(within(goals).getByText('1 de 2')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Meta antiga' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Favoritas' })).toHaveTextContent('Queridas')
    expect(screen.getByRole('region', { name: 'Outras listas' })).toHaveTextContent('Sozinha')

    await user.click(screen.getByRole('button', { name: 'Encerradas 1' }))
    expect(await screen.findByRole('link', { name: 'Meta antiga' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Meta aberta' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Buscar listas' }), 'nada')
    expect(screen.getByText('Nenhuma lista encontrada.')).toBeInTheDocument()
  })

  it('creates a goal and refuses dates out of order', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    const { history } = await renderApp('/app/listas')

    await user.click(await screen.findByRole('button', { name: 'Nova meta' }))
    const form = within(screen.getByRole('dialog'))
    const save = form.getByRole('button', { name: 'Criar lista' })
    expect(save).toBeDisabled()
    await user.type(form.getByRole('textbox', { name: 'Nome' }), 'Feriado')
    const from = form.getByLabelText('Começa em')
    const to = form.getByLabelText('Completar até')
    await user.clear(from)
    await user.type(from, '2027-02-10')
    await user.clear(to)
    await user.type(to, '2027-02-01')
    expect(form.getByText('A data final precisa vir depois do começo.')).toBeInTheDocument()
    expect(save).toBeDisabled()
    await user.clear(to)
    await user.type(to, '2027-02-28')
    await user.click(save)

    await waitFor(() => expect(history.location.pathname).toBe('/app/listas/7'))
    expect(sent[0]).toEqual([
      'POST /api/shelfaware/v1/lists/',
      expect.objectContaining({
        name: 'Feriado',
        goal: { start: '2027-02-10', end: '2027-02-28', count_before: false },
        rules: null,
      }),
    ])
  })

  it('shows the pace and counts what was seen before', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/listas/7')

    const panel = await screen.findByRole('region', { name: 'Meta' })
    expect(panel).toHaveTextContent('1 de 3')
    expect(panel).toHaveTextContent('1 título a cada 17 dias')
    expect(panel).toHaveTextContent('Conta só o que for terminado a partir de 1 de dezembro.')
    expect(screen.getByText('Visto em 3 de dez.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Faltam 2' }))
    expect(screen.queryByRole('link', { name: 'Um' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Contar mesmo assim: Dois' }))
    expect(await screen.findByText('Dois conta para a meta.')).toBeInTheDocument()
    expect(sent).toContainEqual(['PUT /api/shelfaware/v1/lists/7/items/2/counted/', null])
  })

  it('asks the date before marking as done', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/listas/7')

    await user.click(await screen.findByRole('button', { name: 'Marcar como feito: Três' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(sent).toEqual([])
    await user.click(dialog.getByRole('button', { name: 'Sem data' }))

    await waitFor(() =>
      expect(sent).toContainEqual(['PATCH /api/shelfaware/v1/items/3/', { status: 'Completed', date: null }]),
    )
    expect(await screen.findByText('Três: concluído, mas fora do período da meta.')).toBeInTheDocument()
  })

  it('arranges with the arrows and into a new section', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    await renderApp('/app/listas/7')

    await user.click(await screen.findByRole('button', { name: 'Organizar' }))
    await user.click(screen.getByRole('button', { name: 'Subir Três' }))
    await waitFor(() =>
      expect(sent).toContainEqual([
        'PUT /api/shelfaware/v1/lists/7/order/',
        { sections: [{ id: null, name: '', items: [1, 3, 2] }] },
      ]),
    )

    await user.click(screen.getByRole('button', { name: 'Nova seção' }))
    expect(screen.getByRole('region', { name: 'Nova seção' })).toBeInTheDocument()
  })

  it('deletes only after asking', async () => {
    const { sent } = server()
    const user = userEvent.setup()
    const { history } = await renderApp('/app/listas/7')

    await user.click(await screen.findByRole('button', { name: 'Mais ações' }))
    await user.click(screen.getByRole('menuitem', { name: 'Excluir' }))
    expect(sent).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Excluir lista' }))

    await waitFor(() => expect(history.location.pathname).toBe('/app/listas'))
    expect(sent).toContainEqual(['DELETE /api/shelfaware/v1/lists/7/', null])
  })

  it('draws among what is left', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/app/listas/7')

    await user.click(await screen.findByRole('button', { name: 'Decidir por mim' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByRole('heading', { level: 3 }).textContent).toMatch(/Dois|Três/)
    expect(dialog.getByText('Saiu entre 2 títulos que faltam.')).toBeInTheDocument()
  })

  it('says when the list is gone', async () => {
    server()
    await renderApp('/app/listas/9')

    expect(await screen.findByText('Esta lista não existe mais.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Listas' })).toBeInTheDocument()
  })

  it('shows the running goals on Início', async () => {
    server({ results: [card(1, 'Meta aberta', { goal }), card(3, 'Comum')] })
    await renderApp('/app/')

    const section = await screen.findByRole('region', { name: 'Metas' })
    expect(await within(section).findByRole('link', { name: 'Meta aberta' })).toBeInTheDocument()
    expect(within(section).queryByRole('link', { name: 'Comum' })).not.toBeInTheDocument()
  })

  it('finds by another name, and reaches the next page of the catalogue', async () => {
    const found = (id: number, name: string, extra: object = {}) => ({
      media_type: 'anime',
      source: 'mal',
      media_id: String(id),
      title: name,
      image: null,
      item_id: null,
      status: null,
      yamtrack_url: `/details/mal/anime/${id}/x`,
      ...extra,
    })
    const sent: unknown[] = []
    mockServer((path, method, url, body) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path === '/api/shelfaware/v1/lists/7/' && method === 'GET') return [200, detail()]
      if (path === '/api/shelfaware/v1/lists/7/items/') {
        sent.push(JSON.parse(body!))
        return [204]
      }
      if (path === '/api/shelfaware/v1/search/') {
        const page = Number(new URL(url, 'http://x').searchParams.get('page'))
        const results =
          page === 1
            ? [found(1, 'Shigatsu', { english: 'Your Lie in April', year: 2014 })]
            : [found(2, 'Mirai', { unreleased: true })]
        return [200, { page, total_pages: 2, results }]
      }
      return [200, { results: [], total: 0, library_total: 0, next_offset: null }]
    })
    const user = userEvent.setup()
    await renderApp('/app/listas/7')

    await user.click(await screen.findByRole('button', { name: 'Adicionar títulos' }))
    const dialog = await screen.findByRole('dialog', { name: 'Adicionar títulos' })
    await user.type(within(dialog).getByRole('searchbox'), 'april')
    await user.click(await within(dialog).findByRole('button', { name: 'Buscar no catálogo' }))

    expect(await within(dialog).findByText('Your Lie in April')).toBeInTheDocument()
    expect(within(dialog).getByText('Anime, 2014')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Ver mais' }))
    expect(await within(dialog).findByText('Anime, Ainda não lançado')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Pôr na lista: Mirai' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ title: { media_type: 'anime', media_id: '2' } })
  })

  it('leaves what is not out yet waiting in a goal (spec 0029)', async () => {
    server({
      list: detail({
        total: 4,
        waiting: 2,
        waiting_within: 1,
        done: 2,
        done_in_period: 2,
        minutes_left: 0,
        sections: [
          {
            id: null,
            name: '',
            items: [
              item(1, 'Um', { done: true, done_on: '2026-12-03', in_period: true }),
              item(2, 'Dois', { done: true, done_on: '2026-12-04', in_period: true }),
              item(3, 'Três', { unreleased: true, release_date: '2027-01-15' }),
              item(4, 'Quatro', { unreleased: true }),
            ],
          },
        ],
      }),
    })
    const user = userEvent.setup()
    await renderApp('/app/listas/7')

    const panel = await screen.findByRole('region', { name: 'Meta' })
    expect(within(panel).getByText('2 de 2')).toBeInTheDocument()
    expect(within(panel).getByText('2 aguardando estreia')).toBeInTheDocument()
    expect(within(panel).getByText('Em dia, aguardando 1')).toBeInTheDocument()
    expect(screen.getByText('Estreia em 15 de janeiro de 2027')).toBeInTheDocument()
    expect(screen.getByText('Sem data de estreia')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar como feito: Três' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decidir por mim' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Faltam 0' }))
    expect(screen.getByText('Nada aqui.')).toBeInTheDocument()
  })
})
