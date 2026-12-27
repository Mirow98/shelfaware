import { Link } from '@tanstack/react-router'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AlbumCardData } from '../../app/music'
import { formatScore } from '../title'
import { artistText, useArtistName } from './artistNames'
import { MusicCover } from './MusicCover'

/** Um álbum numa fileira de álbuns: na busca, no artista e na página de outro. */
export function AlbumCard({ album, line }: { album: AlbumCardData; line?: 'artist' | 'kind' }) {
  const { t, i18n } = useTranslation()
  const name = useArtistName()
  const year = album.released.slice(0, 4)
  const first = line === 'kind' ? t(`music.kind.${album.kind}`) : artistText(album.artists, name)

  return (
    <article className="min-w-0">
      <Link to="/musica/album/$mbid" params={{ mbid: album.mbid }} className="group block min-w-0 rounded">
        <MusicCover image={album.image} title={album.title} className="rounded transition-transform group-hover:-translate-y-1" />
        <p className="mt-2 truncate text-sm leading-5 font-semibold" title={album.title}>
          {album.title}
        </p>
        <p className="truncate text-[13px] leading-[18px] text-quiet">{[first, year].filter(Boolean).join(' · ')}</p>
        {(album.heard > 0 || album.score !== null) && (
          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-[18px] text-ink">
            {album.heard > 0 && (
              <span className="truncate tabular-nums">
                {album.total === null
                  ? t('music.heardSome', { count: album.heard })
                  : t('music.heardShort', { heard: album.heard, total: album.total })}
              </span>
            )}
            {album.score !== null && (
              <span className="flex flex-none items-center gap-1 tabular-nums" title={t('music.albumScore')}>
                <Star size={12} aria-hidden="true" fill="currentColor" />
                <span className="sr-only">{t('music.albumScore')}</span>
                {formatScore(album.score, i18n.language)}
              </span>
            )}
          </p>
        )}
      </Link>
    </article>
  )
}

export const ALBUM_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 gap-y-6'
