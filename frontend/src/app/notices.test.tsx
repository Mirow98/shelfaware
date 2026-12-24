import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DialogPanel, DialogRoot } from '../components/ui/dialog'
import i18n from '../i18n'
import { NoticeProvider } from './notices'
import { useNotify } from './notify'

const undo = vi.fn()

function Marker() {
  const notify = useNotify()
  return (
    <button type="button" onClick={() => notify('Visto.', { label: 'Desfazer', run: undo })}>
      Marcar
    </button>
  )
}

const later = (ms: number) => act(() => vi.advanceTimersByTime(ms))

function setup() {
  render(
    <NoticeProvider>
      <Marker />
    </NoticeProvider>,
  )
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  vi.useFakeTimers({ shouldAdvanceTime: true })
  undo.mockClear()
})

afterEach(() => vi.useRealTimers())

describe('notice', () => {
  it('closes by its button without undoing', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'Marcar' }))

    await user.click(screen.getByRole('button', { name: 'Fechar aviso' }))

    expect(screen.queryByText('Visto.')).not.toBeInTheDocument()
    expect(undo).not.toHaveBeenCalled()
  })

  it('still goes away by itself after a touch', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'Marcar' }))

    await user.pointer({ keys: '[TouchA]', target: screen.getByText('Visto.') })
    later(10001)

    expect(screen.queryByText('Visto.')).not.toBeInTheDocument()
  })

  it('stays while the mouse is over it', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'Marcar' }))

    await user.hover(screen.getByText('Visto.'))
    later(10001)

    expect(screen.getByText('Visto.')).toBeInTheDocument()
  })

  it('leaves an open panel open when it is used', async () => {
    const closed = vi.fn()
    render(
      <NoticeProvider>
        <DialogRoot open onOpenChange={closed}>
          <DialogPanel title="Painel" description="" closeLabel="Fechar">
            <Marker />
          </DialogPanel>
        </DialogRoot>
      </NoticeProvider>,
    )
    // O jsdom não carrega o CSS que deixa o aviso clicável com um painel aberto.
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime, pointerEventsCheck: 0 })
    await user.click(screen.getByRole('button', { name: 'Marcar' }))
    later(10)

    await user.click(screen.getByRole('button', { name: 'Fechar aviso' }))

    expect(closed).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Painel' })).toBeInTheDocument()
  })
})
