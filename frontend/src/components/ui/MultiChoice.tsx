// Escolher várias opções com busca. Fechado, mostra as escolhidas; aberto, um
// painel com o campo e a lista, que não se fecha a cada escolha.
import { Check, ListFilter, X } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { fold } from '../../app/text'
import { DialogPanel, DialogRoot, DialogTrigger } from './dialog'

export type Option = { key: string; label: string; chosen: boolean }

type Props = {
  /** O nome do grupo: "Listas", "Suas tags". */
  label: string
  /** O que o botão que abre diz. */
  button: string
  options: Option[]
  onToggle: (key: string) => void
  /** Antes do nome de cada escolhida. */
  icon?: ReactNode
}

export function MultiChoice({ label, button, options, onToggle, icon }: Props) {
  const { t } = useTranslation()
  const chosen = options.filter((option) => option.chosen)

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chosen.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-label={t('choice.remove', { name: option.label })}
          onClick={() => onToggle(option.key)}
          className="flex h-11 flex-none items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-sidebar md:h-9"
        >
          {icon}
          <span className="max-w-52 truncate">{option.label}</span>
          <X size={15} aria-hidden="true" />
        </button>
      ))}
      <DialogRoot>
        <DialogTrigger className="flex h-11 flex-none items-center gap-2 rounded-full bg-control px-4 text-sm font-semibold hover:bg-selected md:h-9">
          <ListFilter size={15} aria-hidden="true" />
          {button}
        </DialogTrigger>
        <Choices label={label} options={options} onToggle={onToggle} />
      </DialogRoot>
    </div>
  )
}

function Choices({ label, options, onToggle }: Pick<Props, 'label' | 'options' | 'onToggle'>) {
  const { t } = useTranslation()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const key = fold(typed)
  const found = options.filter((option) => fold(option.label).includes(key))
  const at = Math.min(active, found.length - 1)

  const move = (to: number) => {
    setActive(to)
    document.getElementById(`${id}-${found[to]?.key}`)?.scrollIntoView?.({ block: 'nearest' })
  }

  const press = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') move(Math.min(at + 1, found.length - 1))
    else if (event.key === 'ArrowUp') move(Math.max(at - 1, 0))
    else if (event.key === 'Enter') {
      if (found[at]) onToggle(found[at].key)
    } else return
    event.preventDefault()
  }

  return (
    <DialogPanel
      title={label}
      description={t('choice.hint')}
      closeLabel={t('common.close')}
      // No celular vem de cima: o teclado cobre a parte de baixo.
      top
      onOpenAutoFocus={(event) => {
        // No toque, o campo só abre o teclado quando a pessoa o toca.
        if (window.matchMedia?.('(hover: none)').matches) return
        event.preventDefault()
        input.current?.focus()
      }}
    >
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-activedescendant={found[at] ? `${id}-${found[at].key}` : undefined}
        aria-label={t('choice.search')}
        placeholder={t('choice.search')}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
          setActive(0)
        }}
        onKeyDown={press}
        className="h-11 flex-none rounded-lg bg-bg px-3 placeholder:text-quiet"
      />
      <ul id={`${id}-list`} role="listbox" aria-label={label} aria-multiselectable="true" className="flex max-h-[40dvh] flex-col gap-1 overflow-y-auto">
        {found.map((option, index) => (
          <li
            key={option.key}
            id={`${id}-${option.key}`}
            role="option"
            aria-selected={option.chosen}
            // O foco fica no campo, para digitar e escolher sem voltar a ele.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onToggle(option.key)}
            className={`flex min-h-11 flex-none cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-semibold hover:bg-selected ${index === at ? 'bg-control' : ''}`}
          >
            <span aria-hidden="true" className={`grid size-5 flex-none place-items-center rounded border ${option.chosen ? 'border-ink bg-ink text-sidebar' : 'border-quiet'}`}>
              {option.chosen && <Check size={14} />}
            </span>
            <span className="min-w-0 break-words">{option.label}</span>
          </li>
        ))}
      </ul>
      {found.length === 0 && (
        <p role="status" className="text-sm text-quiet">
          {t('choice.none')}
        </p>
      )}
    </DialogPanel>
  )
}
