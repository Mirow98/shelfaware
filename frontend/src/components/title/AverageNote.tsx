// A média do que há embaixo de um título, dita como média: não é nota dada (spec 0030).
import { useTranslation } from 'react-i18next'
import type { components } from '../../api/schema'
import { formatScore } from '../title'

export type Average = components['schemas']['Average']

export function AverageNote({ average, className = '' }: { average?: Average | null; className?: string }) {
  const { t, i18n } = useTranslation()
  if (!average) return null
  return (
    <p className={`text-[13px] text-soft ${className}`}>
      {t(average.of === 'seasons' ? 'average.seasons' : 'average.episodes', {
        score: formatScore(average.score, i18n.language),
        count: average.count,
      })}
    </p>
  )
}
