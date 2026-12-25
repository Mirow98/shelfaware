import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import i18n from '../../i18n'
import { NumberInput } from './NumberInput'

function Minutes({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start)
  return <NumberInput label="Minutos" value={value} onChange={setValue} max={59} jump={5} />
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
})

const field = () => screen.getByRole('spinbutton', { name: 'Minutos' })
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

describe('number field', () => {
  it('starts empty and walks in jumps, to the next round number', async () => {
    render(<Minutes />)

    await press('Diminuir: Minutos')
    expect(field()).toHaveValue(null)
    await press('Aumentar: Minutos')
    expect(field()).toHaveValue(5)

    await userEvent.clear(field())
    await userEvent.type(field(), '12')
    await press('Aumentar: Minutos')
    expect(field()).toHaveValue(15)
    await userEvent.clear(field())
    await userEvent.type(field(), '12')
    await press('Diminuir: Minutos')
    expect(field()).toHaveValue(10)
  })

  it('stops at both ends', async () => {
    render(<Minutes start="57" />)

    await press('Aumentar: Minutos')
    await press('Aumentar: Minutos')
    expect(field()).toHaveValue(59)
    expect(screen.getByRole('button', { name: 'Aumentar: Minutos' })).toHaveAttribute('aria-disabled', 'true')
  })
})
