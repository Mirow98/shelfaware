// Escolher várias opções com busca. Fechado, mostra as escolhidas; aberto, um
// painel com o campo e a lista, que não se fecha a cada escolha.
import { Check, ListFilter, Plus, X } from 'lucide-react'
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
  /** Com ela, um nome que não existe pode ser criado. */
  onCreate?: (name: string) => void
  maxLength?: number
  /** Quantas escolhidas mostrar; as outras ficam atrás de um "e mais 6". */
  most?: number
}

export function MultiChoice({ label, button, options, onToggle, icon, onCreate, maxLength, most = Infinity }: Props) {
  const { t } = useTranslation()
  const chosen = options.filter((option) => option.chosen)
  const others = chosen.slice(most)
  const more = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const chip = (option: Option) => (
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
  )

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chosen.slice(0, most).map(chip)}
      {others.length > 0 && (
        <DialogRoot>
          <DialogTrigger ref={more} className="flex h-11 flex-none items-center rounded-full px-4 text-sm font-semibold ring-1 ring-quiet ring-inset hover:bg-selected md:h-9">
            {t('choice.others', { count: others.length })}
          </DialogTrigger>
          <DialogPanel
            title={label}
            description={t('choice.othersHint')}
            closeLabel={t('common.close')}
            onCloseAutoFocus={(event) => {
              // Tirada a última, o botão que abriu já não existe.
              if (more.current) return
              event.preventDefault()
              opener.current?.focus()
            }}
          >
            <div className="flex flex-wrap gap-2">{others.map(chip)}</div>
          </DialogPanel>
        </DialogRoot>
      )}
      <DialogRoot>
        <DialogTrigger ref={opener} className="flex h-11 flex-none items-center gap-2 rounded-full bg-control px-4 text-sm font-semibold hover:bg-selected md:h-9">
          <ListFilter size={15} aria-hidden="true" />
          {button}
        </DialogTrigger>
        <ChoicePanel label={label} options={options} onToggle={onToggle} onCreate={onCreate} maxLength={maxLength} />
      </DialogRoot>
    </div>
  )
}

type PanelProps = Pick<Props, 'label' | 'options' | 'onToggle' | 'onCreate' | 'maxLength'> & { hint?: string }

/** Só o painel, para quem tem o próprio botão de abrir. */
export function ChoicePanel({ label, hint, options, onToggle, onCreate, maxLength }: PanelProps) {
  const { t } = useTranslation()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const key = fold(typed)
  const found = options.filter((option) => fold(option.label).includes(key))
  const name = typed.trim()
  const creates = !!onCreate && !!key && !options.some((option) => fold(option.label) === key)
  const rows = found.length + (creates ? 1 : 0)
  const at = Math.min(active, rows - 1)

  const choose = (index: number) => {
    if (found[index]) return onToggle(found[index].key)
    if (!creates || index !== found.length) return
    onCreate(name)
    setTyped('')
    setActive(0)
  }

  const move = (to: number) => {
    setActive(to)
    document.getElementById(`${id}-${to}`)?.scrollIntoView?.({ block: 'nearest' })
  }

  const press = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') move(Math.min(at + 1, rows - 1))
    else if (event.key === 'ArrowUp') move(Math.max(at - 1, 0))
    else if (event.key === 'Enter') choose(at)
    else return
    event.preventDefault()
  }

  return (
    <DialogPanel
      title={label}
      description={hint ?? t('choice.hint')}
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
        aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
        aria-label={t(onCreate ? 'choice.searchOrCreate' : 'choice.search')}
        placeholder={t(onCreate ? 'choice.searchOrCreate' : 'choice.search')}
        maxLength={maxLength}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
          setActive(0)
        }}
        onKeyDown={press}
        className="h-11 flex-none rounded-lg bg-bg px-3 placeholder:text-quiet [&::-webkit-search-cancel-button]:hidden"
      />
      <ul id={`${id}-list`} role="listbox" aria-label={label} aria-multiselectable="true" className="flex max-h-[40dvh] flex-col gap-1 overflow-y-auto">
        {found.map((option, index) => (
          <li
            key={option.key}
            id={`${id}-${index}`}
            role="option"
            aria-selected={option.chosen}
            // O foco fica no campo, para digitar e escolher sem voltar a ele.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
            className={`flex min-h-11 flex-none cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-semibold hover:bg-selected ${index === at ? 'bg-control' : ''}`}
          >
            <span aria-hidden="true" className={`grid size-5 flex-none place-items-center rounded border ${option.chosen ? 'border-ink bg-ink text-sidebar' : 'border-quiet'}`}>
              {option.chosen && <Check size={14} />}
            </span>
            <span className="min-w-0 break-words">{option.label}</span>
          </li>
        ))}
        {creates && (
          <li
            id={`${id}-${found.length}`}
            role="option"
            aria-selected="false"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(found.length)}
            className={`flex min-h-11 flex-none cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-semibold hover:bg-selected ${at === found.length ? 'bg-control' : ''}`}
          >
            <Plus size={18} aria-hidden="true" className="flex-none" />
            <span className="min-w-0 break-words">{t('choice.create', { name })}</span>
          </li>
        )}
      </ul>
      {rows === 0 && (
        <p role="status" className="text-sm text-quiet">
          {t('choice.none')}
        </p>
      )}
    </DialogPanel>
  )
}
