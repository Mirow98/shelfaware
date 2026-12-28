import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** Cobre a imagem borrada; um toque a mostra. */
export function Reveal({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-label={t('spoiler.show')}
      title={t('spoiler.show')}
      onClick={onClick}
      className={`absolute grid place-items-center ${className || 'inset-0'}`}
    >
      <span className="grid size-9 place-items-center rounded-full bg-black/60">
        <Eye size={18} aria-hidden="true" />
      </span>
    </button>
  )
}
