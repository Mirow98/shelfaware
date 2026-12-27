import { Link, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTrack, useTrackAction, type TrackPage } from '../app/music'
import { ScoreField } from '../components/card/ScoreField'
import { AlbumCard, ALBUM_GRID } from '../components/music/AlbumCard'
import { Artists } from '../components/music/Artists'
import { MusicCover } from '../components/music/MusicCover'
import { Hero, MusicPage } from '../components/music/MusicPage'
import { createPlayer } from '../components/music/player'
import { FavoriteButton, HearButton, SongRecord, StatusPair } from '../components/music/SongRecord'
import { TrackLyrics } from '../components/music/TrackLyrics'
import { TrackVideo, VideoLinks } from '../components/music/TrackVideo'
import { formatLength } from '../components/music/song'

export function TrackRoute() {
  const { mbid } = useParams({ from: '/musica/faixa/$mbid' })
  const query = useTrack(mbid)
  // Outra música, outro estado: o vídeo para e os rascunhos recomeçam.
  return <MusicPage query={query}>{(track) => <Track key={mbid} track={track} />}</MusicPage>
}

function Track({ track }: { track: TrackPage }) {
  const { t } = useTranslation()
  const action = useTrackAction(track)
  const [player] = useState(createPlayer)
  const [linking, setLinking] = useState(false)
  const { album } = track

  return (
    <>
      <Hero color={track.colors?.background}>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
          <div className="flex min-w-0 items-end gap-4">
            <MusicCover
              image={album?.image ?? null}
              title={album?.title ?? track.title}
              small
              className="!w-24 flex-none rounded-lg shadow-2xl md:!w-30"
            />
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-3xl leading-8 font-extrabold break-words [font-stretch:80%] md:text-4xl md:leading-10">
                {track.title}
              </h1>
              <p className="font-semibold">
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
            </div>
          </div>
          <div className="flex w-full flex-none flex-col gap-3 lg:w-84">
            <div className="flex gap-2">
              <HearButton track={track} action={action} className="flex-1" />
              <FavoriteButton track={track} action={action} />
            </div>
            <StatusPair track={track} action={action} />
          </div>
        </div>
      </Hero>

      <div className="grid items-start gap-x-10 gap-y-8 px-4 pt-2 pb-12 md:px-7 lg:grid-cols-[minmax(0,1fr)_21rem]">
        {/* Na vertical em qualquer largura: o vídeo e, logo abaixo, a letra. */}
        <div className="flex w-full max-w-180 min-w-0 flex-col gap-3 max-lg:justify-self-center">
          <TrackVideo track={track} player={player} editing={linking} onDone={() => setLinking(false)} onChange={() => setLinking(true)} />
          <TrackLyrics track={track} player={player} />
          {track.video && !linking && <VideoLinks video={track.video} onChange={() => setLinking(true)} />}
        </div>
        <aside className="flex min-w-0 flex-col gap-6">
          <ScoreField value={track.score} onChange={(score) => action.mutate({ kind: 'change', change: { score } })} />
          <SongRecord track={track} action={action} />
        </aside>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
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
