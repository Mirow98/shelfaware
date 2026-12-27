import { useParams } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useArtist, type ArtistPage } from '../app/music'
import { AlbumCard, ALBUM_GRID } from '../components/music/AlbumCard'
import { MusicCover } from '../components/music/MusicCover'
import { Hero, MusicPage } from '../components/music/MusicPage'

const GROUPS = ['album', 'ep', 'single', 'live', 'compilation', 'soundtrack', 'other'] as const

export function ArtistRoute() {
  const { mbid } = useParams({ from: '/musica/artista/$mbid' })
  const query = useArtist(mbid)
  return <MusicPage query={query}>{(artist) => <Artist artist={artist} />}</MusicPage>
}

function Artist({ artist }: { artist: ArtistPage }) {
  const { t } = useTranslation()
  // O catálogo não tem foto de artista: o alto é feito das capas dos álbuns.
  const covers = artist.albums
    .filter((album) => album.image)
    .sort((one, other) => Number(other.kind === 'album') - Number(one.kind === 'album'))
    .slice(0, 4)

  return (
    <>
      <Hero>
        <div className="flex flex-col gap-5 md:flex-row md:items-end">
          {covers.length > 0 && (
            <div aria-hidden="true" className="grid w-44 flex-none grid-cols-2 self-center overflow-hidden rounded-lg md:self-auto">
              {covers.map((album) => (
                <MusicCover key={album.mbid} image={album.image} title={album.title} small />
              ))}
            </div>
          )}
          <h1 className="min-w-0 text-4xl leading-10 font-extrabold break-words [font-stretch:80%] md:text-6xl md:leading-16">
            {artist.name}
          </h1>
        </div>
      </Hero>
      <div className="flex flex-col gap-10 px-4 pt-2 pb-12 md:px-7">
        {artist.albums.length === 0 && <p className="text-quiet">{t('music.noReleases')}</p>}
        {GROUPS.map((kind) => {
          const albums = artist.albums.filter((album) => album.kind === kind)
          if (albums.length === 0) return null
          return (
            <section key={kind} aria-label={t(`music.group.${kind}`)} className="flex flex-col gap-4">
              <h2 className="text-lg font-bold">{t(`music.group.${kind}`)}</h2>
              <div className={ALBUM_GRID}>
                {albums.map((album) => (
                  <AlbumCard key={album.mbid} album={album} line="kind" />
                ))}
              </div>
            </section>
          )
        })}
        <p className="text-sm">
          <a
            href={`https://musicbrainz.org/artist/${artist.mbid}`}
            target="_blank"
            rel="noreferrer"
            className="text-quiet underline underline-offset-4"
          >
            {t('music.onMusicBrainz')}
          </a>
        </p>
      </div>
    </>
  )
}
