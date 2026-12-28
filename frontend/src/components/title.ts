import type { TFunction } from 'i18next'
import type { components } from '../api/schema'

export type Title = components['schemas']['Title']

/** A chave de um título numa fileira: o card de um anime fica no lugar quando a temporada atual muda. */
export const keyOf = (title: { id: number; mbid?: string; group?: { key: string | number } | null }): string | number =>
  title.mbid ?? title.group?.key ?? title.id

/**
 * Como o título aparece: o card de um anime de várias temporadas leva o nome, a
 * capa e a nota do anime. O resto, e o que os botões mudam, é da temporada atual.
 */
export function face<T extends Title>(title: T): T {
  const { group } = title
  if (!group) return title
  return {
    ...title,
    title: group.name,
    image: group.image,
    colors: group.colors,
    // Só de episódios, não é nota dada: vai como média.
    score: group.averaged ? null : group.score,
    average: group.averaged && group.score !== null ? { score: group.score, count: group.seasons, of: 'seasons' } : undefined,
    favorite: title.favorite || group.favorite,
  }
}

/** A temporada e o episódio de um anime com várias; sem saber, só o episódio. */
export function episodeText({ group }: Title, episode: number, t: TFunction, alone: () => string): string {
  return group?.position && group.seasons > 1
    ? t('card.seasonEpisode', { season: group.position, total: group.seasons, n: episode })
    : alone()
}

/** A nota sempre com uma casa: 7,0 e não 7. */
export function formatScore(score: number, language: string): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(score)
}

/** Meio ponto para cima ou para baixo; 7,3 vai para 7,0 ou 7,5. */
export function stepScore(value: number, by: 1 | -1): number {
  const next = by > 0 ? Math.floor(value * 2) / 2 + 0.5 : Math.ceil(value * 2) / 2 - 0.5
  return Math.min(10, Math.max(0, next))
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
    if (media_type === 'anime') return episodeText(title, progress, t, () => t('card.episode', { n: progress }))
    if (media_type === 'tv') return t('card.watched', { n: progress })
  }
  return t(`status.${status}`, { context: title.media_type })
}
