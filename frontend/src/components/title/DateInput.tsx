// Um campo de data com o botão de limpar, que o campo do navegador nem sempre tem.
import { X } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { FIELD } from './fields'

type Props = { label: string; time: boolean; value: string; onChange: (value: string) => void }

export function DateInput({ label, time, value, onChange }: Props) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-quiet">
      <label htmlFor={id}>{label}</label>
      <div className="flex gap-1">
        <input
          id={id}
          type={time ? 'datetime-local' : 'date'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={FIELD}
        />
        {value && (
          <button
            type="button"
            aria-label={t('edit.clear', { field: label })}
            title={t('edit.clear', { field: label })}
            onClick={() => onChange('')}
            className="grid size-11 flex-none place-items-center rounded-lg hover:bg-control"
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
