import type { TFunction } from 'i18next'
import type { components } from '../api/schema'

export type Title = components['schemas']['Title']

/** A nota sempre com uma casa: 7,0 e não 7. */
export function formatScore(score: number, language: string): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(score)
}

/** A linha curta sob o título: onde a pessoa está, ou o status. */
export function detailText(title: Title, t: TFunction): string {
  const { media_type, status, progress } = title
  // No Yamtrack, o progresso de um jogo é contado em minutos.
  if (media_type === 'game' && progress > 0) {
    return progress < 60
      ? t('card.minutes', { n: progress })
      : t('card.hours', { n: Math.floor(progress / 60) })
  }
  if (status === 'In progress' && progress > 0) {
    // Anime guarda o episódio atual; série, o total de episódios vistos.
    if (media_type === 'anime') return t('card.episode', { n: progress })
    if (media_type === 'tv') return t('card.watched', { n: progress })
  }
  return t(`status.${status}`)
}
