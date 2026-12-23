import type { TFunction } from 'i18next'

/** O que sai num lançamento: a estreia, o episódio, o capítulo... */
export function whatComes(mediaType: string, season: number | null, number: number | null, t: TFunction): string {
  if (mediaType === 'movie') return t('releases.premiere')
  if (number === null) return t('releases.release')
  switch (mediaType) {
    case 'tv':
      return t('releases.episodeOfSeason', { season, number })
    case 'anime':
      return t('releases.episode', { number })
    case 'manga':
      return t('releases.chapter', { number })
    case 'comic':
      return t('releases.issue', { number })
    default:
      return t('releases.release')
  }
}
