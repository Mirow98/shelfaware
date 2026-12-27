import { Link } from '@tanstack/react-router'
import { Heart, Music, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTrackAction, type Song } from '../../app/music'
import type { Status } from '../../routes/library-search'
import { Board } from '../Card'
import { mediaColor } from '../media'
import { formatScore } from '../title'
import { StatusIcon } from '../title/StatusIcon'
import { Artists } from './Artists'
import { MusicCover } from './MusicCover'

function HeartButton({ song }: { song: Song }) {
  const { t } = useTranslation()
  const action = useTrackAction()
  return (
    <button
      type="button"
      aria-pressed={song.favorite}
      aria-label={t(song.favorite ? 'music.unfavorite' : 'music.favorite', { title: song.title })}
      disabled={action.isPending}
      onClick={() => action.mutate({ mbid: song.mbid, title: song.title, change: { favorite: !song.favorite } })}
      className="-my-[9px] ml-auto grid size-9 flex-none place-items-center rounded-full hover:bg-control aria-pressed:text-ink"
    >
      <Heart size={15} aria-hidden="true" fill={song.favorite ? 'currentColor' : 'none'} />
    </button>
  )
}

function Score({ score }: { score: number | null }) {
  const { i18n } = useTranslation()
  if (score === null) return null
  return (
    <span className="flex flex-none items-center gap-1 tabular-nums">
      <Star size={12} aria-hidden="true" fill="currentColor" />
      {formatScore(score, i18n.language)}
    </span>
  )
}

/** O card da música na biblioteca de músicas: a capa do álbum, inteira. */
export function SongCard({ song }: { song: Song }) {
  const { t } = useTranslation()
  // O que a busca encontrou aparece destacado.
  const marked = (field: Song['matched'][number]) => (song.matched.includes(field) ? 'text-match' : '')

  return (
    <article className="relative min-w-0">
      <div className="px-[9px]">
        <Link
          to="/musica/faixa/$mbid"
          params={{ mbid: song.mbid }}
          aria-label={t('music.open', { title: song.title })}
          className="block rounded-t transition-transform hover:-translate-y-1.5 focus-visible:-translate-y-1.5"
        >
          <MusicCover image={song.image} title={song.title} className="rounded-t" />
        </Link>
      </div>
      <Board color={mediaColor('music')} />
      <div className="px-[9px] pt-2.5 text-[13px] leading-[18px]">
        <p className={`truncate text-sm leading-5 font-semibold ${marked('title')}`} title={song.title}>
          {song.title}
        </p>
        <p className={`truncate text-soft ${marked('artist')}`}>
          <Artists artists={song.artists} />
        </p>
        <p className={`truncate text-quiet ${marked('album')}`}>
          {song.album && (
            <Link to="/musica/album/$mbid" params={{ mbid: song.album.mbid }} className="hover:underline">
              {song.album.title}
            </Link>
          )}
        </p>
        <div className="mt-1 flex items-center gap-2 text-quiet">
          {song.status && (
            <span className="flex flex-none" title={t('music.albumStatus', { status: t(`status.${song.status as Status}`, { context: 'music' }) })}>
              <StatusIcon status={song.status as Status} size={14} />
              <span className="sr-only">{t('music.albumStatus', { status: t(`status.${song.status as Status}`, { context: 'music' }) })}</span>
            </span>
          )}
          <Score score={song.score} />
          <HeartButton song={song} />
        </div>
      </div>
    </article>
  )
}

/**
 * A mesma música entre filmes e séries: a capa quadrada no pé do lugar de sempre,
 * com um disco aparecendo atrás, para nenhum outro card mudar de tamanho.
 */
export function ShelfSongCard({ song }: { song: Song }) {
  const { t } = useTranslation()

  return (
    <article className="relative min-w-0">
      <div className="px-[9px]">
        <Link
          to="/musica/faixa/$mbid"
          params={{ mbid: song.mbid }}
          aria-label={t('music.open', { title: song.title })}
          className="relative block aspect-2/3 transition-transform hover:-translate-y-1.5 focus-visible:-translate-y-1.5"
        >
          <svg aria-hidden="true" viewBox="0 0 100 150" className="absolute inset-0 size-full">
            <circle cx="50" cy="50" r="47" fill="#0E0F12" />
            <g fill="none" stroke="#2C2F37" strokeWidth="1">
              <circle cx="50" cy="50" r="40" />
              <circle cx="50" cy="50" r="32" />
              <circle cx="50" cy="50" r="24" />
            </g>
            <circle cx="50" cy="50" r="15" fill="var(--color-music)" />
            <circle cx="50" cy="50" r="3" fill="#0E0F12" />
          </svg>
          <div className="absolute inset-x-0 bottom-0 shadow-[0_-6px_12px_rgb(0_0_0/0.45)]">
            <MusicCover image={song.image} title={song.title} />
          </div>
        </Link>
      </div>
      <Board color={mediaColor('music')} />
      <div className="px-[9px] pt-2.5">
        <p className="truncate text-sm leading-5 font-semibold" title={song.title}>
          {song.title}
        </p>
        <div className="mt-[3px] flex items-center gap-1.5 text-[13px] leading-[18px] text-quiet">
          <Music size={14} aria-hidden="true" className="flex-none" />
          <span className="sr-only">{t('mediaOne.music')}</span>
          <span className="min-w-0 flex-1 truncate">
            <Artists artists={song.artists} />
          </span>
          <Score score={song.score} />
          <HeartButton song={song} />
        </div>
      </div>
    </article>
  )
}
