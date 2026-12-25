// Os dois campos do ano de lançamento. Só vale um ano inteiro: enquanto se
// digita, o filtro anterior continua.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { YEARS } from '../routes/library-search'
import { NumberInput } from './ui/NumberInput'

type Props = {
  from?: number
  to?: number
  /** O primeiro e o último ano que há na biblioteca. */
  first?: number | null
  last?: number | null
  onChange: (change: { from?: number; to?: number }) => void
}

export function YearRange({ from, to, first, last, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <div className="flex w-full max-w-sm gap-3">
      <Year label={t('library.yearFrom')} name={t('library.yearFromName')} value={from} start={first} onChange={(value) => onChange({ from: value })} />
      <Year label={t('library.yearTo')} name={t('library.yearToName')} value={to} start={last} onChange={(value) => onChange({ to: value })} />
    </div>
  )
}

type YearProps = {
  label: string
  name: string
  value?: number
  start?: number | null
  onChange: (value?: number) => void
}

function Year({ label, name, value, start, onChange }: YearProps) {
  const text = value?.toString() ?? ''
  const [typed, setTyped] = useState(text)
  const [seen, setSeen] = useState(value)
  // O endereço mudou por fora ("Limpar filtros", voltar): o campo acompanha.
  if (seen !== value) {
    setSeen(value)
    setTyped(text)
  }

  return (
    <NumberInput
      label={label}
      name={name}
      value={typed}
      min={YEARS.min}
      max={YEARS.max}
      start={start ?? undefined}
      placeholder={start?.toString() ?? ''}
      onChange={(next) => {
        setTyped(next)
        const year = Number(next)
        if (next === '') onChange(undefined)
        else if (Number.isInteger(year) && year >= YEARS.min && year <= YEARS.max) onChange(year)
      }}
      onBlur={() => setTyped(text)}
    />
  )
}
