// Como os artistas de um álbum ou faixa são escritos.
import { useTranslation } from 'react-i18next'
import type { Credit } from '../../app/music'

/** O "Vários artistas" do MusicBrainz, que não é um artista. */
export const VARIOUS = '89ad4ac3-39f7-470e-963a-56509c546377'

export function useArtistName() {
  const { t } = useTranslation()
  return (artist: Credit) => (artist.mbid === VARIOUS ? t('music.various') : artist.name)
}

export function artistText(artists: Credit[], name: (artist: Credit) => string): string {
  return artists.map((artist) => name(artist) + artist.joined).join('')
}
