import type { TFunction } from 'i18next'
import type { Episode } from '../../app/sync'

/** "T1 · E2", ou só o número num anime. */
export const episodeCode = (t: TFunction, episode: Episode) =>
  episode.season === null
    ? t('sync.picker.number', { number: episode.number })
    : t('sync.picker.code', { season: episode.season, number: episode.number })
