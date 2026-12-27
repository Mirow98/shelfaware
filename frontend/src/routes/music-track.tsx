import { Link, useParams } from '@tanstack/react-router'
import { Bookmark, BookmarkCheck, Heart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTrack, useTrackAction, type TrackChange, type TrackPage } from '../app/music'
import { ScoreField } from '../components/card/ScoreField'
import { AlbumCard, ALBUM_GRID } from '../components/music/AlbumCard'
import { Artists } from '../components/music/Artists'
import { MusicCover } from '../components/music/MusicCover'
import { Hero, MusicPage } from '../components/music/MusicPage'
import { TrackLyrics } from '../components/music/TrackLyrics'
import { TrackVideo } from '../components/music/TrackVideo'
import { formatLength } from '../components/music/song'

const BUTTON = 'flex h-11 items-center gap-2 rounded-lg bg-white/10 px-4 text-sm font-semibold hover:bg-white/15'

export function TrackRoute() {
  const { mbid } = useParams({ from: '/musica/faixa/$mbid' })
  const query = useTrack(mbid)
  return <MusicPage query={query}>{(track) => <Track track={track} />}</MusicPage>
}

function Track({ track }: { track: TrackPage }) {
  const { t } = useTranslation()
  const action = useTrackAction()
  const { album } = track
  const change = (what: TrackChange) => action.mutate({ mbid: track.mbid, title: track.title, change: what })

  return (
    <>
      <Hero color={track.colors?.background}>
        <div className="flex flex-col gap-5 md:flex-row md:items-start">
          <MusicCover
            image={album?.image ?? null}
            title={album?.title ?? track.title}
            large
            className="!w-42 flex-none self-center rounded-lg shadow-2xl md:self-start"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <h1 className="text-3xl leading-9 font-extrabold break-words [font-stretch:80%] md:text-5xl md:leading-14">
              {track.title}
            </h1>
            <p className="text-lg font-semibold">
              <Artists artists={track.artists} />
            </p>
            <p className="text-sm text-soft">
              {album && (
                <>
                  <Link to="/musica/album/$mbid" params={{ mbid: album.mbid }} className="underline underline-offset-4">
                    {album.title}
                  </Link>
                  {' · '}
                </>
              )}
              {[track.number && t('music.trackNumber', { n: track.number }), track.length && formatLength(track.length)]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <ScoreField value={track.score} onChange={(score) => change({ score })} className="max-w-sm" />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={track.favorite}
                onClick={() => change({ favorite: !track.favorite })}
                className={BUTTON}
              >
                <Heart size={18} aria-hidden="true" fill={track.favorite ? 'currentColor' : 'none'} />
                {t(track.favorite ? 'card.favorite' : 'music.favorite', { title: track.title })}
              </button>
              <button type="button" onClick={() => change({ kept: !track.kept })} className={BUTTON}>
                {track.kept ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
                {t(track.kept ? 'music.unkeep' : 'music.keep')}
              </button>
            </div>
          </div>
        </div>
      </Hero>
      {/* No computador, a letra fica ao lado do vídeo; no celular, abaixo dele. */}
      <div className="grid items-start gap-x-10 gap-y-6 px-4 pt-2 pb-12 md:px-7 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <TrackVideo key={track.mbid} mbid={track.mbid} title={track.title} video={track.video} />
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <TrackLyrics key={track.mbid} mbid={track.mbid} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {track.albums.length > 0 && (
            <>
              <h2 className="text-lg font-bold">{t('music.onAlbums')}</h2>
              <div className={ALBUM_GRID}>
                {track.albums.map((one) => (
                  <AlbumCard key={one.mbid} album={one} line="artist" />
                ))}
              </div>
            </>
          )}
          <p className="text-sm">
            <a
              href={`https://musicbrainz.org/recording/${track.mbid}`}
              target="_blank"
              rel="noreferrer"
              className="text-quiet underline underline-offset-4"
            >
              {t('music.onMusicBrainz')}
            </a>
          </p>
        </div>
      </div>
    </>
  )
}
