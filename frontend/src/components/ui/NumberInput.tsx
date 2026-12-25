// Um campo de número com os botões de menos e mais no estilo do app, no lugar
// das setinhas do navegador.
import { Minus, Plus } from 'lucide-react'
import { useId, type Ref } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  ref?: Ref<HTMLInputElement>
  label: string
  /** Quando o rótulo visível não basta para quem não vê a tela. */
  name?: string
  value: string
  onChange: (value: string) => void
  min?: number
  max?: number
  /** De quanto em quanto os botões andam; digitando vale qualquer número. */
  jump?: number
  /** Com o campo vazio, o primeiro toque no "+" leva a este valor. */
  start?: number
  placeholder?: string
  onBlur?: () => void
  className?: string
}

const BUTTON = 'grid w-9 flex-none place-items-center text-soft hover:bg-white/10 hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-30 [@media(hover:none)]:w-11'

export function NumberInput({ ref, label, name, value, onChange, min = 0, max = Infinity, jump = 1, start, placeholder, onBlur, className = 'flex-1' }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const now = value === '' ? null : Number(value)
  const fit = (next: number) => String(Math.min(max, Math.max(min, next)))
  // Vazio conta como o mínimo: o "+" dá o primeiro passo a partir dele.
  const less = () => now !== null && now > min && onChange(fit(Math.ceil(now / jump) * jump - jump))
  const more = () => {
    if (now === null && start !== undefined) return onChange(String(start))
    if ((now ?? 0) < max) onChange(fit(Math.floor((now ?? 0) / jump) * jump + jump))
  }

  return (
    <div className={`flex min-w-0 flex-col gap-1 text-sm text-quiet ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="flex h-11 overflow-hidden rounded-lg bg-bg ring-1 ring-white/20 focus-within:ring-2 focus-within:ring-ink">
        {/* Fora do Tab: no teclado as setas já fazem o mesmo. */}
        <button type="button" tabIndex={-1} aria-label={t('number.less', { name: name ?? label })} aria-disabled={now === null || now <= min} onClick={less} className={BUTTON}>
          <Minus size={16} aria-hidden="true" />
        </button>
        <input
          ref={ref}
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max === Infinity ? undefined : max}
          aria-label={name}
          placeholder={placeholder ?? String(min)}
          value={value}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          className="w-full min-w-0 flex-1 bg-transparent text-center text-base font-semibold text-ink tabular-nums outline-none [appearance:textfield] placeholder:font-normal placeholder:text-quiet/60 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button type="button" tabIndex={-1} aria-label={t('number.more', { name: name ?? label })} aria-disabled={(now ?? 0) >= max} onClick={more} className={BUTTON}>
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
