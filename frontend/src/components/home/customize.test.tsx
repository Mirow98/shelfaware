import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockServer, ME, renderApp } from '../../test-app'

const title = (id: number, name: string) => ({
  id,
  media_type: 'movie',
  title: name,
  image: null,
  status: 'Planning',
  score: null,
  progress: 0,
  finished_at: null,
  added_at: '2026-12-03T12:00:00Z',
  quick_action: null,
  source: 'tmdb',
  media_id: '7',
  yamtrack_url: `/details/${id}`,
  colors: null,
  favorite: false,
  tags: [],
  played_on: [],
})

const DEFAULT = ['continue', 'releases']
const ALL = ['continue', 'releases', 'planned', 'recent', 'favorites', 'list:3']

const section = (id: string) => ({ id, name: id === 'list:3' ? 'Fim de semana' : null })

/** Um servidor que guarda a disposição, como o de verdade. */
function server({ start = DEFAULT, refuses = false } = {}) {
  const saved = { sections: start }
  const layout = () => ({
    sections: saved.sections.map(section),
    available: ALL.filter((id) => !saved.sections.includes(id)).map(section),
    media_types: ['movie'],
  })
  const calls = mockServer((path, method, url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/home/layout/')) {
      if (method !== 'GET' && refuses) return [500]
      if (method === 'PUT') saved.sections = JSON.parse(body).sections
      if (method === 'DELETE') saved.sections = DEFAULT
      return [200, layout()]
    }
    if (path.endsWith('/home/continue/')) return [200, { results: [], total: 0 }]
    if (path.endsWith('/home/releases/')) return [200, { results: [], today: '2026-12-23', week_start: 'monday' }]
    const list = url.searchParams.get('list')
    return [200, { results: [title(1, list ? 'Da lista' : 'Na fila')], total: 1, outside_list: list ? 2 : null }]
  })
  return { calls, saved }
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1036)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const names = () => screen.getAllByRole('region').map((region) => region.querySelector('h2')!.textContent)
const inPanel = () => within(screen.getByRole('dialog', { name: 'Personalizar início' }))

async function openPanel() {
  await userEvent.click(await screen.findByRole('link', { name: 'Personalizar início' }))
}

describe('customising home', () => {
  it('orders, hides and adds sections from the panel, at once and saved', async () => {
    const { saved } = server()
    await renderApp('/')
    await openPanel()

    await userEvent.click(inPanel().getByRole('button', { name: 'Descer Continuar' }))
    await waitFor(() => expect(saved.sections).toEqual(['releases', 'continue']))
    expect(inPanel().getByText('Continuar: posição 2 de 2')).toBeInTheDocument()
    expect(inPanel().getByRole('button', { name: 'Descer Continuar' })).toHaveFocus()

    await userEvent.click(inPanel().getByRole('button', { name: 'Ocultar Próximos lançamentos' }))
    await userEvent.click(inPanel().getByRole('button', { name: 'Adicionar Lista: Fim de semana' }))
    await waitFor(() => expect(saved.sections).toEqual(['continue', 'list:3']))

    await userEvent.click(inPanel().getByRole('button', { name: 'Concluir' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(names()).toEqual(['Continuar', 'Lista: Fim de semana'])
  })

  it('restores the default and can undo that', async () => {
    const { saved } = server({ start: ['planned'] })
    await renderApp('/')
    await openPanel()

    await userEvent.click(inPanel().getByRole('button', { name: 'Restaurar padrão' }))
    await waitFor(() => expect(saved.sections).toEqual(DEFAULT))

    // O jsdom não aplica as classes que deixam o aviso clicável por cima do painel.
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    await user.click(screen.getByRole('button', { name: 'Desfazer', hidden: true }))
    await waitFor(() => expect(saved.sections).toEqual(['planned']))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('goes back to what is saved when saving fails', async () => {
    server({ refuses: true })
    await renderApp('/')
    await openPanel()

    await userEvent.click(inPanel().getByRole('button', { name: 'Ocultar Continuar' }))

    expect(await screen.findByText('Não foi possível salvar a disposição.')).toBeInTheDocument()
    await waitFor(() => expect(inPanel().getByRole('button', { name: 'Ocultar Continuar' })).toBeInTheDocument())
  })

  it('moves and hides on the page itself on wide screens', async () => {
    const { saved } = server()
    await renderApp('/')

    const handle = await screen.findByRole('button', { name: 'Mover Continuar: arraste ou use as setas' })
    handle.focus()
    await userEvent.keyboard('{ArrowDown}')

    await waitFor(() => expect(saved.sections).toEqual(['releases', 'continue']))
    expect(screen.getByText('Continuar: posição 2 de 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover Continuar: arraste ou use as setas' })).toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: 'Ocultar Continuar' }))
    await waitFor(() => expect(saved.sections).toEqual(['releases']))
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(saved.sections).toEqual(['releases', 'continue']))
  })

  it('adds a section between two others', async () => {
    const { saved } = server()
    await renderApp('/')

    const buttons = await screen.findAllByRole('button', { name: 'Adicionar seção aqui' })
    await userEvent.click(buttons[1])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Favoritos' }))

    await waitFor(() => expect(saved.sections).toEqual(['continue', 'favorites', 'releases']))
  })

  it('leaves arranging to the panel on phones', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    server()
    await renderApp('/')

    await screen.findByRole('region', { name: 'Continuar' })
    expect(screen.queryByRole('button', { name: /^Mover|^Ocultar|Adicionar seção/ })).not.toBeInTheDocument()
    await openPanel()
    expect(inPanel().getByRole('button', { name: 'Ocultar Continuar' })).toBeInTheDocument()
  })

  it('says when every section was hidden', async () => {
    server({ start: [] })
    await renderApp('/')

    expect(await screen.findByText('O Início está sem seções.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar seção' }))
    expect(inPanel().getByRole('button', { name: 'Adicionar Desejados' })).toBeInTheDocument()
  })

  it('fills the extra shelves from the library', async () => {
    const { calls } = server({ start: ['planned', 'list:3'] })
    await renderApp('/')

    const planned = await screen.findByRole('region', { name: 'Desejados' })
    await waitFor(() => expect(planned).toHaveTextContent('Desde 3 de dez.'))
    const list = screen.getByRole('region', { name: 'Lista: Fim de semana' })
    expect(within(list).getByRole('link', { name: '2 itens da lista não aparecem aqui' })).toHaveAttribute(
      'href',
      expect.stringContaining('/list/3'),
    )
    expect(calls).toContain('GET /api/shelfaware/v1/library/?songs=true&status=Planning&sort=added')
    expect(calls).toContain('GET /api/shelfaware/v1/library/?list=3&sort=listed')
  })
})
