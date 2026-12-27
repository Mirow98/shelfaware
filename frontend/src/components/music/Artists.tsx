import { Link } from '@tanstack/react-router'
import { Fragment } from 'react'
import type { Credit } from '../../app/music'
import { useArtistName, VARIOUS } from './artistNames'

/** Os artistas na ordem e com as palavras que os ligam, cada um com sua página. */
export function Artists({ artists }: { artists: Credit[] }) {
  const name = useArtistName()
  return artists.map((artist, at) => (
    <Fragment key={`${artist.mbid}-${at}`}>
      {artist.mbid === VARIOUS ? (
        name(artist)
      ) : (
        <Link to="/musica/artista/$mbid" params={{ mbid: artist.mbid }} className="hover:underline">
          {artist.name}
        </Link>
      )}
      {artist.joined}
    </Fragment>
  ))
}
