import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from '../../i18n'
import { render } from '../../test-render'
import type { Title } from '../title'
import { Shelf } from './Shelf'

const titles = (count: number, prefix = 'Título'): Title[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    media_type: 'movie',
    title: `${prefix} ${index + 1}`,
    image: null,
    status: 'Completed',
    score: null,
    progress: 0,
    finished_at: null,
    added_at: '2026-12-01T12:00:00Z',
    quick_action: null,
    source: 'tmdb',
    media_id: '7',
    yamtrack_url: `/details/${index + 1}`,
    colors: null,
    favorite: false,
    tags: [],
    played_on: [],
    on_steam: false,
    steam_last_played: null,
  }))

// 1036 px: 4 capas, a vitrine e 4 livros.
function size(width: number) {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width)
}

function phone() {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
}

const covers = () => Array.from(document.querySelectorAll('[data-slot="cover"] a'), (a) => a.getAttribute('aria-label'))
const display = () => within(document.querySelector('[data-slot="display"]') as HTMLElement).getByRole('link')
const book = (number: number) => screen.getByRole('button', { name: `Mostrar Título ${number}` })

beforeAll(async () => {
  await i18n.changeLanguage('pt-BR')
})

beforeEach(() => size(1036))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('shelf', () => {
  it('shows covers first, then the display slot and the books', () => {
    render(<Shelf label="Sua biblioteca" titles={titles(20)} />)

    expect(covers()).toEqual(['Título 1', 'Título 2', 'Título 3', 'Título 4'])
    expect(display()).toHaveAccessibleName('Título 5')
    expect(screen.getAllByRole('button', { name: /^Mostrar/ })).toHaveLength(4)
    expect(screen.getByText('1/5')).toBeInTheDocument()
  })

  it('has no books or arrows when everything fits', () => {
    render(<Shelf label="Sua biblioteca" titles={titles(3)} />)

    expect(covers()).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /^Mostrar|página|Próxima|Anterior/ })).not.toBeInTheDocument()
  })

  it('opens a book by keyboard focus or click', () => {
    render(<Shelf label="Sua biblioteca" titles={titles(20)} />)

    fireEvent.focus(book(7))
    expect(display()).toHaveAccessibleName('Título 7')
    expect(book(7)).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(book(8))
    expect(display()).toHaveAccessibleName('Título 8')
  })

  it('opens a book only when the pointer rests on it', () => {
    vi.useFakeTimers()
    render(<Shelf label="Sua biblioteca" titles={titles(20)} />)

    fireEvent.mouseMove(book(6), { clientX: 10, clientY: 10 })
    act(() => vi.advanceTimersByTime(100))
    fireEvent.mouseLeave(book(6))
    fireEvent.mouseMove(book(7), { clientX: 60, clientY: 10 })
    act(() => vi.advanceTimersByTime(200))
    expect(display()).toHaveAccessibleName('Título 5')

    act(() => vi.advanceTimersByTime(30))
    expect(display()).toHaveAccessibleName('Título 7')
  })

  it('turns the books into covers on the next page', () => {
    render(<Shelf label="Sua biblioteca" titles={titles(10)} />)
    const next = screen.getByRole('button', { name: 'Próxima página' })

    fireEvent.click(next)
    expect(covers()).toEqual(['Título 5', 'Título 6', 'Título 7', 'Título 8'])
    expect(screen.getByText('2/3')).toBeInTheDocument()

    fireEvent.click(next)
    fireEvent.click(next)
    expect(covers()).toEqual(['Título 9', 'Título 10'])
    expect(next).toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Página anterior' }))
    expect(screen.getByText('2/3')).toBeInTheDocument()
  })

  it('starts each media of its menu on the first page', () => {
    const onChange = vi.fn()
    const menu = { options: ['all', 'movie', 'game'], value: 'all', onChange }
    const { rerender } = render(<Shelf label="Sua biblioteca" titles={titles(10)} menu={menu} />)
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))

    fireEvent.click(screen.getByRole('button', { name: 'Jogos' }))
    expect(onChange).toHaveBeenCalledWith('game')
    rerender(<Shelf label="Sua biblioteca" titles={titles(10, 'Jogo')} menu={{ ...menu, value: 'game' }} />)

    expect(covers()[0]).toBe('Jogo 1')
    expect(screen.getByRole('button', { name: 'Jogos' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says when it has nothing', () => {
    render(<Shelf label="Sua biblioteca" titles={[]} emptyMessage="Nada em andamento." />)

    expect(screen.getByText('Nada em andamento.')).toBeInTheDocument()
  })

  it('keeps the cover size when the media menu leaves', () => {
    const widths = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-slot="cover"]'), (node) => node.style.width)
    const menu = { options: ['all', 'movie'], value: 'all', onChange: () => {} }
    const { rerender } = render(<Shelf label="Sua biblioteca" titles={titles(20)} menu={menu} />)
    const [size] = widths()
    expect(widths()).toHaveLength(3)

    rerender(<Shelf label="Sua biblioteca" titles={titles(20)} menuColumn />)

    // A mesma capa; a coluna que o menu deixou vira mais um livro.
    expect(widths()[0]).toBe(size)
    expect(screen.queryByRole('group', { name: 'Mídia na estante' })).not.toBeInTheDocument()
  })

  it('explains a failure, offers to retry and keeps the menu', () => {
    const onRetry = vi.fn()
    const menu = { options: ['all', 'movie'], value: 'all', onChange: () => {} }
    render(<Shelf label="Sua biblioteca" titles={undefined} failed onRetry={onRetry} menu={menu} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar a estante.')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Filmes' })).toBeInTheDocument()
  })

  it('shows placeholders only when loading takes long', () => {
    vi.useFakeTimers()
    render(<Shelf label="Sua biblioteca" titles={undefined} />)
    act(() => vi.advanceTimersByTime(150))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    act(() => vi.advanceTimersByTime(100))
    expect(screen.getByRole('status')).toHaveTextContent('Carregando')
  })

  it('is a row of covers on phones, without books or arrows', () => {
    phone()
    render(<Shelf label="Sua biblioteca" titles={titles(20)} />)

    expect(covers()).toHaveLength(20)
    expect(screen.queryByRole('button', { name: /^Mostrar|página|Próxima|Anterior/ })).not.toBeInTheDocument()
  })
})
