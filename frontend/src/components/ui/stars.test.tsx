import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import { DialogPanel, DialogRoot } from './dialog'
import { Stars } from './Stars'

/** As estrelas em 200 px: cada uma com 20, cada meia com 10. */
const BOX = { left: 0, top: 100, width: 200, height: 44, right: 200, bottom: 144, x: 0, y: 100, toJSON: () => ({}) }

function setup(value: number | null = null) {
  const chosen = vi.fn()
  render(<Stars value={value} label="Nota" onChoose={chosen} />)
  const slider = screen.getByRole('slider', { name: 'Nota' })
  const filled = () => Array.from(slider.querySelectorAll('[data-fill]')).reduce((sum, star) => sum + Number(star.getAttribute('data-fill')), 0)
  return { chosen, slider, filled, user: userEvent.setup() }
}

const at = (clientX: number, clientY = 120) => ({ clientX, clientY, button: 0, pointerId: 1 })

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX)
})

afterEach(() => vi.restoreAllMocks())

describe('stars', () => {
  it.each([
    [145, 7.5],
    [155, 8],
    [1, 0.5],
    [200, 10],
  ])('takes a press at %i px as %f', (x, score) => {
    const { chosen, slider } = setup()

    fireEvent.pointerDown(slider, at(x))
    fireEvent.pointerUp(slider, at(x))

    expect(chosen).toHaveBeenCalledExactlyOnceWith(score)
  })

  it('follows a slide and saves only on release', () => {
    const { chosen, slider, filled } = setup(2)

    fireEvent.pointerDown(slider, at(40))
    fireEvent.pointerMove(slider, at(170))

    expect(filled()).toBe(8.5)
    expect(slider).toHaveAttribute('aria-valuetext', '8,5 de 10')
    expect(chosen).not.toHaveBeenCalled()

    fireEvent.pointerUp(slider, at(170))

    expect(chosen).toHaveBeenCalledExactlyOnceWith(8.5)
  })

  it('keeps the earlier score when the slide ends far from the stars', () => {
    const { chosen, slider, filled } = setup(6)

    fireEvent.pointerDown(slider, at(170))
    fireEvent.pointerMove(slider, at(170, 300))
    expect(filled()).toBe(6)
    fireEvent.pointerUp(slider, at(170, 300))

    expect(chosen).not.toHaveBeenCalled()
  })

  it('shows a finer score as it is and leaves it alone', () => {
    const { chosen, slider, filled } = setup(7.3)

    expect(slider).toHaveAttribute('aria-valuetext', '7,3 de 10')
    expect(filled()).toBe(7.5)
    expect(chosen).not.toHaveBeenCalled()
  })

  it('moves half a point by the arrows and saves with Enter', async () => {
    const { chosen, slider, user } = setup(7.3)
    slider.focus()

    await user.keyboard('{ArrowRight}')
    expect(slider).toHaveAttribute('aria-valuenow', '7.5')
    await user.keyboard('{ArrowRight}')
    expect(slider).toHaveAttribute('aria-valuenow', '8')
    expect(chosen).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')

    expect(chosen).toHaveBeenCalledExactlyOnceWith(8)
  })

  it('goes to the ends with Home and End, and gives up with Escape', async () => {
    const { chosen, slider, user } = setup(5)
    slider.focus()

    await user.keyboard('{Home}')
    expect(slider).toHaveAttribute('aria-valuenow', '0.5')
    await user.keyboard('{End}')
    expect(slider).toHaveAttribute('aria-valuenow', '10')
    await user.keyboard('{Escape}{Enter}')

    expect(slider).toHaveAttribute('aria-valuenow', '5')
    expect(chosen).not.toHaveBeenCalled()
  })

  it('gives up a choice with Escape before closing the panel around it', async () => {
    const closed = vi.fn()
    render(
      <DialogRoot open onOpenChange={closed}>
        <DialogPanel title="Painel" description="" closeLabel="Fechar">
          <Stars value={5} label="Nota" onChoose={() => {}} />
        </DialogPanel>
      </DialogRoot>,
    )
    const user = userEvent.setup()
    screen.getByRole('slider').focus()

    await user.keyboard('{End}{Escape}')
    expect(closed).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')

    expect(closed).toHaveBeenCalledWith(false)
  })
})
