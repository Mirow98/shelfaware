// Arrastar capas entre seções: o que é enviado e o desfazer. O jsdom não mede a
// tela, então o arrasto é dado pelos eventos que a biblioteca entrega.
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ME, mockServer, renderApp } from '../../test-app'

type Handlers = {
  onDragStart: (event: object) => void
  onDragOver: (event: object) => void
  onDragEnd: (event: object) => void
}

const captured = vi.hoisted(() => ({ props: null as unknown }))

vi.mock('@dnd-kit/core', async (original) => {
  const real = await original<typeof import('@dnd-kit/core')>()
  return {
    ...real,
    DndContext: (props: Parameters<typeof real.DndContext>[0]) => {
      captured.props = props
      return <real.DndContext {...props} />
    },
  }
})

const context = () => captured.props as Handlers

const item = (id: number, name: string, done = false) => ({
  id,
  media_type: 'movie',
  source: 'tmdb',
  media_id: String(id),
  title: name,
  image: null,
  colors: null,
  yamtrack_url: `/x/${id}`,
  season_number: null,
  episode_number: null,
  in_library: true,
  status: 'Planning',
  done,
  done_on: null,
  in_period: false,
  counted: false,
  finished_before: false,
  finished_before_on: null,
  minutes: 100,
  minutes_left: done ? 0 : 100,
  unreleased: false,
  release_date: '',
  ends_late: false,
})

const detail = {
  id: 7,
  name: 'Fila',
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
  total: 3,
  waiting: 0,
  waiting_within: 0,
  done: 0,
  done_in_period: 0,
  minutes_left: 300,
  without_time: 0,
  media_types: ['movie'],
  front: [],
  front_total: 0,
  last_added: null,
  today: '2026-12-28',
  sections: [
    { id: 1, name: 'Agora', items: [item(1, 'Um'), item(2, 'Dois'), item(3, 'Três')] },
    { id: 2, name: 'Depois', items: [] },
  ],
}

function server(answer = 204) {
  const sent: { sections: { id: number; items: number[] }[] }[] = []
  mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path === '/api/shelfaware/v1/lists/7/order/') {
      sent.push(JSON.parse(body!))
      return answer === 204 ? [204] : [answer, { detail: 'x' }]
    }
    if (path === '/api/shelfaware/v1/lists/7/' && method === 'GET') return [200, detail]
    return [200, { results: [], total: 0, next_offset: null }]
  })
  return sent
}

const event = (id: number, over: number | string | null) => ({ active: { id }, over: over === null ? null : { id: over } })

async function drag(id: number, over: number | string | null) {
  act(() => context().onDragStart(event(id, null)))
  if (over !== null) act(() => context().onDragOver(event(id, over)))
  await act(async () => context().onDragEnd(event(id, over)))
}

const order = (sent: ReturnType<typeof server>) => sent.map((one) => one.sections.map((section) => section.items))

describe('dragging a cover', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('takes it to an empty section, saves at once and undoes', async () => {
    const sent = server()
    const user = userEvent.setup()
    await renderApp('/app/listas/7')
    await screen.findByRole('link', { name: 'Um' })
    expect(screen.queryByRole('region', { name: 'Depois' })).not.toBeInTheDocument()

    act(() => context().onDragStart(event(1, null)))
    expect(screen.getByRole('region', { name: 'Depois' })).toHaveTextContent('Solte aqui')

    act(() => context().onDragOver(event(1, 'section-2')))
    await act(async () => context().onDragEnd(event(1, 'section-2')))

    await waitFor(() => expect(order(sent)).toEqual([[[2, 3], [1]]]))
    expect(await screen.findByText('Um mudou de lugar.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(order(sent).at(-1)).toEqual([[1, 2, 3], []]))
  })

  it('changes the order inside a section', async () => {
    const sent = server()
    await renderApp('/app/listas/7')
    await screen.findByRole('link', { name: 'Um' })

    await drag(1, 3)

    await waitFor(() => expect(order(sent)).toEqual([[[2, 3, 1], []]]))
  })

  it('changes nothing when let go outside', async () => {
    const sent = server()
    await renderApp('/app/listas/7')
    await screen.findByRole('link', { name: 'Um' })

    await drag(1, null)

    expect(sent).toEqual([])
    expect(screen.queryByRole('region', { name: 'Depois' })).not.toBeInTheDocument()
  })

  it('puts the cover back when the server refuses', async () => {
    server(500)
    await renderApp('/app/listas/7')
    await screen.findByRole('link', { name: 'Um' })

    await drag(1, 'section-2')

    await waitFor(() => expect(screen.queryByRole('region', { name: 'Depois' })).not.toBeInTheDocument())
    expect(screen.queryByText('Um mudou de lugar.')).not.toBeInTheDocument()
  })

  it('starts from the cover, and not where part of the order is hidden', async () => {
    server()
    const user = userEvent.setup()
    await renderApp('/app/listas/7')
    const pull = () => {
      const cover = screen.getByRole('link', { name: 'Um' })
      fireEvent.mouseDown(cover, { button: 0, clientX: 0, clientY: 0 })
      fireEvent.mouseMove(document, { clientX: 40, clientY: 0 })
    }
    await screen.findByRole('link', { name: 'Um' })

    pull()
    expect(screen.getByRole('region', { name: 'Depois' })).toBeInTheDocument()
    fireEvent.keyDown(document, { code: 'Escape', key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Depois' })).not.toBeInTheDocument())

    // A biblioteca ainda engole o clique por um instante depois de um arrasto.
    await new Promise((done) => setTimeout(done, 80))
    await user.click(screen.getByRole('button', { name: 'Faltam 3' }))
    pull()

    expect(screen.queryByRole('region', { name: 'Depois' })).not.toBeInTheDocument()
  })
})
