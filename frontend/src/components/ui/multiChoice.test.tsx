import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import i18n from '../../i18n'
import { MultiChoice } from './MultiChoice'

const NAMES = ['Ação', 'Clássicos', 'Para rever']

function Harness() {
  const [chosen, setChosen] = useState<string[]>([])
  return (
    <MultiChoice
      label="Listas"
      button="Escolher listas"
      options={NAMES.map((name) => ({ key: name, label: name, chosen: chosen.includes(name) }))}
      onToggle={(key) => setChosen((all) => (all.includes(key) ? all.filter((one) => one !== key) : [...all, key]))}
    />
  )
}

const options = () => screen.queryAllByRole('option').map((option) => option.textContent)

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

async function open() {
  render(<Harness />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Escolher listas' }))
  return user
}

describe('multiple choice', () => {
  it('searches without minding case or accents', async () => {
    const user = await open()

    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'CLASSIC')

    expect(options()).toEqual(['Clássicos'])
  })

  it('says when nothing matches', async () => {
    const user = await open()

    await user.type(screen.getByRole('combobox'), 'zzz')

    expect(options()).toEqual([])
    expect(screen.getByText('Nada encontrado.')).toBeInTheDocument()
  })

  it('chooses several by keyboard, closes with Escape and gives the focus back', async () => {
    const user = await open()
    expect(screen.getByRole('combobox')).toHaveFocus()

    await user.keyboard('{Enter}{ArrowDown}{ArrowDown}{Enter}')
    expect(screen.getAllByRole('option', { selected: true }).map((one) => one.textContent)).toEqual(['Ação', 'Para rever'])
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Escolher listas' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Tirar Ação' })).toBeInTheDocument()
  })

  it('creates a name that does not exist, only when allowed', async () => {
    const created: string[] = []
    render(
      <MultiChoice label="Tags" button="Escolher tags" options={[{ key: 'rever', label: 'rever', chosen: false }]} onToggle={() => {}} onCreate={(name) => created.push(name)} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Escolher tags' }))
    const input = screen.getByRole('combobox', { name: 'Buscar ou criar' })

    await user.type(input, 'Réver')
    expect(options()).toEqual(['rever'])
    await user.clear(input)
    await user.type(input, 're{ArrowDown}{Enter}')

    expect(created).toEqual(['re'])
    expect(input).toHaveValue('')
  })

  it('takes a chosen one out without opening', async () => {
    const user = await open()
    await user.keyboard('{Enter}{Escape}')

    await user.click(screen.getByRole('button', { name: 'Tirar Ação' }))

    expect(screen.queryByRole('button', { name: 'Tirar Ação' })).not.toBeInTheDocument()
  })
})
