import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { render } from '../../test-render'
import { ME, mockServer, renderApp } from '../../test-app'
import { Book } from '../shelf/Book'
import type { Title } from '../title'

const ALIEN: Title = {
  id: 7,
  media_type: 'movie',
  title: 'Alien',
  image: null,
  status: 'Completed',
  score: null,
  progress: 1,
  finished_at: null,
  yamtrack_url: '/details/7',
  colors: null,
  favorite: false,
  tags: [],
}

/** Um servidor com um filme só, que guarda o que for gravado. */
function server({ fail = 0, start = ALIEN }: { fail?: number; start?: Title } = {}) {
  let title = { ...start }
  const lists = [{ id: 3, name: 'Favoritos da casa', has_item: false }]
  const sent: unknown[] = []
  const calls = mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/tags/')) return [200, { results: ['rever', 'clássico'] }]
    if (path.endsWith('/lists/')) return [200, { results: lists }]
    if (path.endsWith('/lists/3/')) {
      lists[0].has_item = method === 'PUT'
      return [200, {}]
    }
    if (method === 'PATCH') {
      sent.push(JSON.parse(body))
      if (fail) return [fail]
      title = { ...title, ...JSON.parse(body) }
      return [200, title]
    }
    return [200, { results: [title], total: 1, library_total: 1, next_offset: null, media_types: ['movie'] }]
  })
  return { calls, sent }
}

const heart = () => screen.getByRole('button', { name: 'Favorito: Alien' })
const more = () => screen.getByRole('button', { name: 'Mais ações: Alien' })

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1152)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('favourite', () => {
  it('glows at once and is saved', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    expect(screen.queryByTestId('foil')).not.toBeInTheDocument()

    await userEvent.click(heart())

    expect(heart()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('foil')).toBeInTheDocument()
    await waitFor(() => expect(sent).toEqual([{ favorite: true }]))
  })

  it('goes back and says so when saving fails', async () => {
    server({ fail: 500 })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')

    await userEvent.click(heart())

    expect(await screen.findByText('Não foi possível salvar: Alien.')).toBeInTheDocument()
    expect(heart()).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByTestId('foil')).not.toBeInTheDocument()
  })

  it('marks the spine of a book too', () => {
    const noop = () => {}
    render(
      <Book title={{ ...ALIEN, favorite: true }} height={200} selected={false} onOpen={noop} onMove={noop} onLeave={noop} />,
    )

    const book = screen.getByRole('button', { name: /favorit|favourite/i })
    expect(book.firstElementChild).toHaveClass('foil-spine')
  })
})

describe('title panel', () => {
  it('works by keyboard and gives the focus back', async () => {
    server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')

    more().focus()
    await userEvent.keyboard('{Enter}')
    const panel = await screen.findByRole('dialog', { name: 'Alien' })
    expect(panel).toContainElement(document.activeElement as HTMLElement)
    expect(within(panel).getByRole('link', { name: 'Abrir no Yamtrack' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(more()).toHaveFocus()
  })

  it('adds a tag reusing the existing name, then removes it', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())
    const panel = await screen.findByRole('dialog')
    await within(panel).findByRole('button', { name: 'rever' })

    await userEvent.type(within(panel).getByRole('textbox', { name: 'Nova tag' }), 'REVER{Enter}')

    expect(await screen.findByText('Tag rever adicionada.')).toBeInTheDocument()
    expect(sent).toEqual([{ tags: ['rever'] }])
    // Já está no título: sai das sugestões.
    expect(within(panel).queryByRole('button', { name: 'rever' })).not.toBeInTheDocument()

    await userEvent.click(within(panel).getByRole('button', { name: 'Remover a tag rever' }))

    await waitFor(() => expect(sent).toEqual([{ tags: ['rever'] }, { tags: [] }]))
  })

  it('suggests other tags, ignoring accents', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())
    const panel = await screen.findByRole('dialog')

    await userEvent.type(within(panel).getByRole('textbox', { name: 'Nova tag' }), 'classi')
    expect(within(panel).queryByRole('button', { name: 'rever' })).not.toBeInTheDocument()
    await userEvent.click(await within(panel).findByRole('button', { name: 'clássico' }))

    await waitFor(() => expect(sent).toEqual([{ tags: ['clássico'] }]))
  })

  it('refreshes the list only after closing', async () => {
    const { calls } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    const reads = () => calls.filter((call) => call.startsWith('GET /api/shelfaware/v1/library/')).length
    const before = reads()

    await userEvent.click(more())
    const panel = await screen.findByRole('dialog')
    await userEvent.click(within(panel).getByRole('button', { name: 'Favorito' }))
    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Favorito' })).toHaveAttribute('aria-pressed', 'true'))
    expect(reads()).toBe(before)

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(reads()).toBe(before + 1))
  })
})

describe('score', () => {
  it('is given from the bar, in half points', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    const star = () => screen.getByRole('button', { name: 'Nota: Alien' })

    await userEvent.click(star())
    expect(screen.getByRole('button', { name: 'Aumentar nota' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nota' }))

    await waitFor(() => expect(sent).toEqual([{ score: 7.5 }]))
    expect(star()).toHaveFocus()
    expect(screen.getByText('7,5', { selector: '[aria-hidden]' })).toBeInTheDocument()
  })

  it('leaves a finer score alone until another is saved', async () => {
    const { sent } = server({ start: { ...ALIEN, score: 7.3 } })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')

    await userEvent.click(screen.getByRole('button', { name: 'Nota: Alien' }))
    const stepper = screen.getByRole('group', { name: 'Nota: Alien' })
    expect(within(stepper).getByText('7,3')).toBeInTheDocument()
    await userEvent.click(within(stepper).getByRole('button', { name: 'Diminuir nota' }))
    expect(within(stepper).getByText('7,0')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('group', { name: 'Nota: Alien' })).not.toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('is removed from the panel', async () => {
    const { sent } = server({ start: { ...ALIEN, score: 9 } })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())

    await userEvent.click(await screen.findByRole('button', { name: 'Remover nota' }))

    await waitFor(() => expect(sent).toEqual([{ score: null }]))
  })
})

describe('status', () => {
  it('asks before completing a series', async () => {
    const { sent } = server({ start: { ...ALIEN, media_type: 'tv', status: 'Planning' } })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())
    const panel = await screen.findByRole('dialog')

    await userEvent.click(within(panel).getByRole('button', { name: 'Concluído' }))
    expect(sent).toEqual([])
    expect(within(panel).getByRole('button', { name: 'Marcar como concluída' })).toHaveFocus()
    await userEvent.click(within(panel).getByRole('button', { name: 'Marcar como concluída' }))

    await waitFor(() => expect(sent).toEqual([{ status: 'Completed' }]))
    expect(await screen.findByText('Status salvo.')).toBeInTheDocument()
  })

  it('changes a film at once', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())

    await userEvent.click(await screen.findByRole('button', { name: 'Pausado' }))

    await waitFor(() => expect(sent).toEqual([{ status: 'Paused' }]))
  })

  it('says when the provider did not answer, changing nothing', async () => {
    server({ fail: 503 })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())
    const panel = await screen.findByRole('dialog')

    await userEvent.click(within(panel).getByRole('button', { name: 'Pausado' }))

    expect(await screen.findByText('O provedor não respondeu. Nada mudou em Alien.')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Concluído' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('lists', () => {
  it('adds the title and takes it out', async () => {
    const { calls } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())
    const list = () => screen.findByRole('button', { name: 'Favoritos da casa' })

    await userEvent.click(await list())
    expect(await screen.findByText('Adicionado à lista Favoritos da casa.')).toBeInTheDocument()
    expect(await list()).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(await list())
    expect(await screen.findByText('Removido da lista Favoritos da casa.')).toBeInTheDocument()

    expect(calls).toContain('PUT /api/shelfaware/v1/items/7/lists/3/')
    expect(calls).toContain('DELETE /api/shelfaware/v1/items/7/lists/3/')
  })
})
