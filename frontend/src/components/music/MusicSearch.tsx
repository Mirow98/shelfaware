import { Link } from '@tanstack/react-router'
import { Check, User } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useMusicSearch, type SearchKind } from '../../app/music'
import { HttpError } from '../../app/session'
import { Notice } from '../states'
import { AlbumCard, ALBUM_GRID } from './AlbumCard'
import { artistText, useArtistName } from './artistNames'
import { MusicCover } from './MusicCover'

const ROW = 'flex min-h-14 min-w-0 items-center gap-3 rounded-lg bg-panel p-2 hover:bg-control'

/** Álbuns, artistas e músicas do catálogo, cada grupo quando chega. */
export function MusicSearch({ query }: { query: string }) {
  const { t } = useTranslation()
  if (!query) return <Notice message={t('music.searchStart')} />
  return (
    <div className="flex flex-col gap-8">
      <Group kind="albums" query={query} />
      <Group kind="artists" query={query} />
      <Group kind="tracks" query={query} />
    </div>
  )
}

function Group({ kind, query }: { kind: SearchKind; query: string }) {
  const { t } = useTranslation()
  const name = useArtistName()
  const search = useMusicSearch(kind, query)
  const busy = search.error instanceof HttpError && search.error.status === 503
  const title = t(`music.${kind}`)

  const inLibrary = (
    <span className="flex flex-none items-center gap-1 pr-2 text-[13px] text-ink">
      <Check size={15} aria-hidden="true" />
      {t('music.inLibrary')}
    </span>
  )

  let content: ReactNode
  if (search.isError) {
    content = (
      <Notice role="alert" message={t(busy ? 'music.busy' : 'music.loadFailed')}>
        <button
          type="button"
          onClick={() => void search.refetch()}
          className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
        >
          {t('common.retry')}
        </button>
      </Notice>
    )
  } else if (!search.data) {
    content = (
      <p role="status" className="animate-pulse text-quiet">
        {t(search.failureCount ? 'music.retrying' : 'common.loading')}
      </p>
    )
  } else if (search.data[kind].length === 0) {
    content = <p className="text-quiet">{t('music.nothing', { query })}</p>
  } else if (kind === 'albums') {
    content = (
      <div className={ALBUM_GRID}>
        {search.data.albums.map((album) => (
          <AlbumCard key={album.mbid} album={album} />
        ))}
      </div>
    )
  } else if (kind === 'artists') {
    content = (
      <ul className="grid gap-2 md:grid-cols-2">
        {search.data.artists.map((artist) => (
          <li key={artist.mbid}>
            <Link to="/musica/artista/$mbid" params={{ mbid: artist.mbid }} className={ROW}>
              <span className="grid size-11 flex-none place-items-center rounded-full bg-control">
                <User size={20} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{artist.name}</span>
                <span className="block truncate text-[13px] text-quiet">
                  {[artist.about, artist.country].filter(Boolean).join(' · ')}
                </span>
              </span>
              {artist.in_library && inLibrary}
            </Link>
          </li>
        ))}
      </ul>
    )
  } else {
    content = (
      <ul className="grid gap-2 md:grid-cols-2">
        {search.data.tracks.map((track) => (
          <li key={track.mbid}>
            <Link to="/musica/faixa/$mbid" params={{ mbid: track.mbid }} className={ROW}>
              <MusicCover image={track.album?.image ?? null} title={track.title} small className="!w-11 flex-none rounded" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{track.title}</span>
                <span className="block truncate text-[13px] text-quiet">
                  {[artistText(track.artists, name), track.album?.title, track.album?.released.slice(0, 4)]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {track.in_library && inLibrary}
            </Link>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {content}
    </section>
  )
}
