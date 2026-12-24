import { fireEvent, render, screen } from '@testing-library/react'
import { usePageGesture } from '../components/shelf/usePageGesture'
import { useDragScroll } from './useDragScroll'

const opened = vi.fn()

function Row() {
  useDragScroll()
  return (
    <div data-testid="row" style={{ overflowX: 'auto' }}>
      <a
        href="#titulo"
        onClick={(event) => {
          event.preventDefault()
          opened()
        }}
      >
        Capa
      </a>
    </div>
  )
}

function Paged({ turn }: { turn: (by: number) => void }) {
  const ref = usePageGesture(turn)
  return (
    <div ref={ref} data-testid="shelf">
      <button type="button" onClick={opened}>
        Capa
      </button>
    </div>
  )
}

const mouse = (clientX: number) => ({ clientX, button: 0, pointerType: 'mouse', pointerId: 1 })

/** O dedo anda de 200 até `to` e solta; o navegador ainda manda o clique. */
function drag(on: Element, to: number) {
  fireEvent.pointerDown(on, mouse(200))
  fireEvent.pointerMove(on, mouse(to))
  fireEvent.pointerUp(on, mouse(to))
  fireEvent.click(on)
}

beforeEach(() => opened.mockClear())

afterEach(() => vi.restoreAllMocks())

describe('a row that scrolls', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1000)
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300)
  })

  it('follows the mouse without opening what was dragged', () => {
    render(<Row />)

    drag(screen.getByRole('link'), 80)

    expect(screen.getByTestId('row').scrollLeft).toBe(120)
    expect(opened).not.toHaveBeenCalled()
  })

  it('still opens on a press that barely moves', () => {
    render(<Row />)

    drag(screen.getByRole('link'), 197)

    expect(screen.getByTestId('row').scrollLeft).toBe(0)
    expect(opened).toHaveBeenCalledTimes(1)
  })
})

describe('a shelf with pages', () => {
  it.each([
    [60, 1],
    [340, -1],
  ])('turns one page on a drag to %i', (to, by) => {
    const turn = vi.fn()
    render(<Paged turn={turn} />)

    drag(screen.getByRole('button'), to)

    expect(turn).toHaveBeenCalledExactlyOnceWith(by)
    expect(opened).not.toHaveBeenCalled()
  })

  it('turns one page for a whole touchpad gesture or Shift with the wheel', () => {
    vi.useFakeTimers()
    const turn = vi.fn()
    render(<Paged turn={turn} />)
    const shelf = screen.getByTestId('shelf')

    for (const deltaX of [2, 30, 60, 40, 10]) fireEvent.wheel(shelf, { deltaX })
    expect(turn.mock.calls).toEqual([[1]])

    vi.advanceTimersByTime(300)
    fireEvent.wheel(shelf, { deltaY: -100, shiftKey: true })
    expect(turn.mock.calls).toEqual([[1], [-1]])
    vi.useRealTimers()
  })

  it('leaves the ordinary wheel to the page', () => {
    const turn = vi.fn()
    render(<Paged turn={turn} />)

    const passed = fireEvent.wheel(screen.getByTestId('shelf'), { deltaY: 100 })

    expect(passed).toBe(true)
    expect(turn).not.toHaveBeenCalled()
  })
})
