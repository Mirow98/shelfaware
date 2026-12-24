// A nota da pessoa: o número, as estrelas e "Tirar nota".
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatScore } from '../title'
import { Stars } from '../ui/Stars'

type Props = { value: number | null; onChange: (score: number | null) => void; className?: string }

export function ScoreField({ value, onChange, className = '' }: Props) {
  const { t, i18n } = useTranslation()
  return (
    <div role="group" aria-label={t('card.scoreLabel')} className={`min-w-0 ${className}`}>
      <Stars
        value={value}
        label={t('card.scoreLabel')}
        onChoose={onChange}
        head={(shown) => (
          <div className="flex min-h-11 items-center gap-3">
            <Star size={20} aria-hidden="true" fill={value === null ? 'none' : 'currentColor'} className="flex-none" />
            <p aria-live="polite" className="min-w-0 flex-1">
              <span className="block text-xl font-bold tabular-nums">{shown === null ? '–' : formatScore(shown, i18n.language)}</span>
              <span className="block text-xs text-soft">{t(value === null ? 'library.unrated' : 'title.yourScore')}</span>
            </p>
            {value !== null && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="h-11 flex-none rounded-lg bg-white/10 px-3 text-sm font-semibold hover:bg-white/20"
              >
                {t('card.removeScore')}
              </button>
            )}
          </div>
        )}
      />
    </div>
  )
}
