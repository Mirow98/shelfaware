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
  added_at: '2026-12-01T12:00:00Z',
  quick_action: null,
  source: 'tmdb',
  media_id: '7',
  yamtrack_url: '/details/7',
  colors: null,
  favorite: false,
  tags: [],
  played_on: [],
  on_steam: false,
  steam_last_played: null,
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
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Escolher tags' }))

    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar ou criar' }), 'REVER')
    // É a mesma tag: não se oferece criar outra.
    expect((await screen.findAllByRole('option')).map((one) => one.textContent)).toEqual(['rever'])
    await userEvent.keyboard('{Enter}')

    expect(await screen.findByText('Tag rever adicionada.')).toBeInTheDocument()
    expect(sent).toEqual([{ tags: ['rever'] }])

    await userEvent.keyboard('{Escape}')
    await userEvent.click(await screen.findByRole('button', { name: 'Tirar rever' }))

    await waitFor(() => expect(sent).toEqual([{ tags: ['rever'] }, { tags: [] }]))
  })

  it('searches the tags, ignoring accents', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Escolher tags' }))

    await userEvent.type(screen.getByRole('combobox', { name: 'Buscar ou criar' }), 'classi')
    expect(screen.queryByRole('option', { name: 'rever' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('option', { name: 'clássico' }))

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
  it('is given from the bar in half points, with undo', async () => {
    const { sent } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    const star = () => screen.getByRole('button', { name: 'Nota: Alien' })

    await userEvent.click(star())
    expect(screen.getByRole('slider', { name: 'Nota: Alien' })).toHaveFocus()
    await userEvent.keyboard('{End}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{Enter}')

    await waitFor(() => expect(sent).toEqual([{ score: 7.5 }]))
    expect(star()).toHaveFocus()
    expect(screen.getByText('7,5', { selector: '[aria-hidden]' })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))

    await waitFor(() => expect(sent).toEqual([{ score: 7.5 }, { score: null }]))
  })

  it('leaves a finer score alone when given up', async () => {
    const { sent } = server({ start: { ...ALIEN, score: 7.3 } })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')

    await userEvent.click(screen.getByRole('button', { name: 'Nota: Alien' }))
    const slider = screen.getByRole('slider', { name: 'Nota: Alien' })
    expect(slider).toHaveAttribute('aria-valuetext', '7,3 de 10')
    await userEvent.keyboard('{ArrowLeft}')
    expect(slider).toHaveAttribute('aria-valuetext', '7,0 de 10')
    await userEvent.keyboard('{Escape}{Escape}')

    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nota: Alien' })).toHaveFocus()
    expect(sent).toEqual([])
  })

  it('is removed from the panel, with undo', async () => {
    const { sent } = server({ start: { ...ALIEN, score: 9 } })
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())

    await userEvent.click(await screen.findByRole('button', { name: 'Tirar nota' }))
    await waitFor(() => expect(sent).toEqual([{ score: null }]))
    // O jsdom não carrega o CSS que deixa o aviso clicável com um painel aberto.
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }), { pointerEventsCheck: 0 })

    await waitFor(() => expect(sent).toEqual([{ score: null }, { score: 9 }]))
    // Usar o aviso não fecha o painel.
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('status', () => {
  it('takes a title out of the library after asking', async () => {
    const { calls } = server()
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
    await userEvent.click(more())

    await userEvent.click(await screen.findByRole('button', { name: 'Remover da biblioteca' }))
    const confirm = await screen.findByRole('dialog', { name: 'Remover Alien da biblioteca?' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remover' }))

    await waitFor(() => expect(calls).toContain('DELETE /api/shelfaware/v1/items/7/'))
    expect(await screen.findByText('Alien saiu da biblioteca.')).toBeInTheDocument()
  })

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

    await userEvent.click(await screen.findByRole('button', { name: 'Escolher listas' }))
    const option = () => screen.findByRole('option', { name: 'Favoritos da casa' })
    await userEvent.click(await option())
    expect(await screen.findByText('Adicionado à lista Favoritos da casa.')).toBeInTheDocument()
    // Continua aberto, com a escolhida marcada.
    expect(await option()).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('button', { name: 'Tirar Favoritos da casa' }))
    expect(await screen.findByText('Removido da lista Favoritos da casa.')).toBeInTheDocument()

    expect(calls).toContain('PUT /api/shelfaware/v1/items/7/lists/3/')
    expect(calls).toContain('DELETE /api/shelfaware/v1/items/7/lists/3/')
  })
})

describe('quick action', () => {
  /** Um título com ação rápida; o servidor de mentira grava e desfaz. */
  function quickServer(start: Partial<Title>, { fail }: { fail?: [number, string] } = {}) {
    let title: Title = { ...ALIEN, status: 'In progress', progress: 3, ...start }
    const before = title
    const sent: unknown[] = []
    const calls = mockServer((path, _method, _url, body) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/progress/undo/')) {
        sent.push(JSON.parse(body))
        title = before
        return [200, title]
      }
      if (path.endsWith('/progress/')) {
        sent.push(JSON.parse(body))
        if (fail) return [fail[0], { detail: fail[1] }]
        title = { ...title, progress: title.progress + 1 }
        return [200, { title, season: 1, episode: 4, undo: 'token' }]
      }
      if (path.endsWith('/lists/')) return [200, { results: [] }]
      if (path.endsWith('/tags/')) return [200, { results: [] }]
      return [200, { results: [title], total: 1, library_total: 1, next_offset: null, media_types: ['tv'] }]
    })
    return { calls, sent }
  }

  const show = async () => {
    await renderApp('/biblioteca')
    await screen.findByText('1 título')
  }

  /** O registro é feito no painel do "⋯": a barra da capa não grava nada. */
  const press = async (label: string) => {
    await userEvent.click(more())
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: label }))
  }

  it('leaves only score, favourite and more on the cover', async () => {
    for (const kind of ['episode', 'hours'] as const) {
      quickServer({ media_type: kind === 'hours' ? 'game' : 'anime', quick_action: kind })
      const { unmount } = await renderApp('/biblioteca')
      await screen.findByText('1 título')

      expect(screen.queryByRole('button', { name: /Próximo|Registrar/ })).not.toBeInTheDocument()
      expect(heart()).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Nota: Alien' })).toBeInTheDocument()
      unmount()
    }
  })

  it('records from the panel and undoes from the notice', async () => {
    const { sent } = quickServer({ media_type: 'tv', quick_action: 'episode' })
    await show()

    await press('Próximo episódio')
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))

    expect(await screen.findByText('Alien: T1 E4 visto.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))

    expect(await screen.findByText('Alien: desfeito.')).toBeInTheDocument()
    expect(sent).toEqual([{ date: expect.any(String) }, { token: 'token' }])
  })

  it('undoes with Ctrl+Z too', async () => {
    const { sent } = quickServer({ media_type: 'anime', quick_action: 'episode' })
    await show()
    await press('Próximo episódio')
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))
    await screen.findByText('Alien: episódio 4 visto.')

    await userEvent.keyboard('{Control>}z{/Control}')

    await waitFor(() => expect(sent).toHaveLength(2))
  })

  it('asks hours and minutes for a game, in the panel', async () => {
    const { sent } = quickServer({ media_type: 'game', quick_action: 'hours' })
    await show()

    await userEvent.click(more())
    const panel = await screen.findByRole('dialog')
    await userEvent.type(within(panel).getByRole('spinbutton', { name: 'Horas' }), '2')
    await userEvent.type(within(panel).getByRole('spinbutton', { name: 'Minutos' }), '15{Enter}')

    await waitFor(() => expect(sent).toEqual([{ amount: 135 }]))
    // Gravou: o painel fecha e o aviso aparece.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('says there is nothing to watch yet', async () => {
    quickServer({ media_type: 'tv', quick_action: 'episode' }, { fail: [409, 'nothing_to_watch'] })
    await show()

    await press('Próximo episódio')
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar' }))

    expect(await screen.findByText('Ainda não há episódio lançado para ver em Alien.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
  })

  it('offers nothing on a completed title', async () => {
    quickServer({ status: 'Completed', quick_action: null })
    await show()

    await userEvent.click(more())

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar como visto|Próximo/ })).not.toBeInTheDocument()
  })
})
