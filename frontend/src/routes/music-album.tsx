import { Link, useParams } from '@tanstack/react-router'
import * as Tabs from '@radix-ui/react-tabs'
import { Heart, Star } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAlbum, useAlbumAction, useTrackAction, type AlbumPage } from '../app/music'
import { formatMinutes } from '../app/record'
import { ScoreField } from '../components/card/ScoreField'
import { ScorePopover } from '../components/card/ScorePopover'
import { TagEditor } from '../components/card/TagEditor'
import { AlbumCard, ALBUM_GRID } from '../components/music/AlbumCard'
import { AlbumRecord } from '../components/music/AlbumRecord'
import { Artists } from '../components/music/Artists'
import { artistText, useArtistName } from '../components/music/artistNames'
import { MusicCover } from '../components/music/MusicCover'
import { Hero, MusicPage } from '../components/music/MusicPage'
import { formatLength } from '../components/music/song'
import { formatScore } from '../components/title'

export function AlbumRoute() {
  const { mbid } = useParams({ from: '/musica/album/$mbid' })
  const query = useAlbum(mbid)
  // Outro álbum, outro estado: rascunhos e abas recomeçam.
  return <MusicPage query={query}>{(album) => <Album key={album.mbid} album={album} />}</MusicPage>
}

function Album({ album }: { album: AlbumPage }) {
  const { t, i18n } = useTranslation()
  const action = useAlbumAction(album)
  const { entry, tracks } = album
  const minutes = Math.round(tracks.reduce((sum, track) => sum + (track.length ?? 0), 0) / 60_000)
  const facts = [
    t(`music.kind.${album.kind}`),
    album.released.slice(0, 4),
    tracks.length > 0 && t('music.tracksCount', { count: tracks.length }),
    minutes > 0 && formatMinutes(minutes, t),
  ].filter(Boolean)

  return (
    <>
      <Hero color={album.colors?.background}>
        <div className="flex flex-col gap-6 md:flex-row md:flex-wrap md:items-start">
          <MusicCover
            image={album.image}
            title={album.title}
            large
            className="!w-56 max-w-full self-center rounded-lg shadow-2xl md:!w-72 md:self-start xl:!w-86"
          />
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-3">
            <h1 className="text-3xl leading-9 font-extrabold break-words [font-stretch:80%] md:text-5xl md:leading-14">
              {album.title}
            </h1>
            <p className="text-lg font-semibold">
              <Artists artists={album.artists} />
            </p>
            <p className="text-sm text-soft">{facts.join(' · ')}</p>
            {entry && (
              <ScoreField
                value={entry.score}
                onChange={(score) => action.mutate({ kind: 'change', change: { score } })}
                className="max-w-sm"
              />
            )}
            {album.track_average && (
              <p className="flex items-center gap-1.5 text-sm text-soft">
                <Star size={14} aria-hidden="true" />
                {t('music.average', {
                  score: formatScore(album.track_average.score, i18n.language),
                  rated: album.track_average.count,
                  total: tracks.length,
                })}
              </p>
            )}
            {entry && (
              <TagEditor
                tags={entry.tags}
                onChange={(tags, message) => action.mutate({ kind: 'change', change: { tags }, message })}
              />
            )}
            {entry && album.editions.length > 1 && <Editions album={album} />}
          </div>
          <aside className="flex w-full min-w-0 flex-col gap-3 xl:w-72">
            <AlbumRecord album={album} />
          </aside>
        </div>
      </Hero>

      <Tabs.Root defaultValue="tracks" className="px-4 pb-12 md:px-7">
        <Tabs.List aria-label={t('music.tabs')} className="flex overflow-x-auto border-b border-board">
          {(['tracks', 'same'] as const).map((tab) => (
            <Tabs.Trigger
              key={tab}
              value={tab}
              className="flex h-12 flex-none items-center border-b-3 border-transparent px-3 font-semibold text-quiet data-[state=active]:border-ink data-[state=active]:text-ink md:px-4"
            >
              {t(tab === 'tracks' ? 'music.tabTracks' : 'music.tabSameArtist')}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="tracks" className="pt-4">
          <Tracks album={album} />
        </Tabs.Content>
        <Tabs.Content value="same" className="pt-5">
          {album.others.length === 0 ? (
            // Só o que já foi visto está guardado: o resto está na página do artista.
            <p className="text-quiet">
              {t('music.seeArtist')} <Artists artists={album.artists} />
            </p>
          ) : (
            <div className={ALBUM_GRID}>
              {album.others.map((other) => (
                <AlbumCard key={other.mbid} album={other} line="kind" />
              ))}
            </div>
          )}
        </Tabs.Content>
        <p className="pt-8 text-sm">
          <a
            href={`https://musicbrainz.org/release-group/${album.mbid}`}
            target="_blank"
            rel="noreferrer"
            className="text-quiet underline underline-offset-4"
          >
            {t('music.onMusicBrainz')}
          </a>
        </p>
      </Tabs.Root>
    </>
  )
}

function Editions({ album }: { album: AlbumPage }) {
  const { t } = useTranslation()
  const action = useAlbumAction(album)
  return (
    <label className="flex max-w-sm flex-col gap-1 text-xs text-soft">
      {t('music.edition')}
      <select
        value={album.edition}
        disabled={action.isPending}
        onChange={(event) => action.mutate({ kind: 'change', change: { edition: event.target.value } })}
        className="h-11 rounded-lg bg-control px-3 text-sm text-ink"
      >
        {album.editions.map((edition) => (
          <option key={edition.id} value={edition.id}>
            {[t('music.editionLabel', { count: edition.tracks }), edition.date.slice(0, 4), edition.about]
              .filter(Boolean)
              .join(' · ')}
          </option>
        ))}
      </select>
    </label>
  )
}

function Tracks({ album }: { album: AlbumPage }) {
  const { t } = useTranslation()
  const name = useArtistName()
  const action = useTrackAction()
  const byAlbum = artistText(album.artists, name)
  const discs = new Set(album.tracks.map((track) => track.disc)).size

  if (album.tracks.length === 0) return <p className="text-quiet">{t('music.noTracks')}</p>

  const head = 'px-2 py-2 text-xs font-semibold text-quiet'
  return (
    <table className="w-full table-fixed text-left">
      <thead>
        <tr className="border-b border-board">
          <th scope="col" className={`${head} w-10`}>
            {t('music.columnNumber')}
          </th>
          <th scope="col" className={head}>
            {t('music.columnTrack')}
          </th>
          <th scope="col" className={`${head} w-20`}>
            {t('music.columnScore')}
          </th>
          <th scope="col" className={`${head} w-20 max-sm:hidden`}>
            {t('music.columnLength')}
          </th>
          <th scope="col" className={`${head} w-14`}>
            <span className="sr-only">{t('music.columnFavorite')}</span>
          </th>
        </tr>
      </thead>
      {[...new Set(album.tracks.map((track) => track.disc))].map((disc) => (
        <tbody key={disc}>
          {discs > 1 && (
            <tr>
              <th scope="colgroup" colSpan={5} className="px-2 pt-4 pb-1 text-sm font-bold">
                {t('music.disc', { n: disc })}
              </th>
            </tr>
          )}
          {album.tracks
            .filter((track) => track.disc === disc)
            .map((track) => {
              const artists = artistText(track.artists, name)
              return (
                <tr key={track.number} className="border-b border-board/60 hover:bg-panel">
                  <td className="px-2 text-sm text-quiet tabular-nums">{track.number}</td>
                  <td className="py-2 pr-2 pl-2">
                    <Link
                      to="/musica/faixa/$mbid"
                      params={{ mbid: track.mbid }}
                      className="block truncate font-semibold hover:underline"
                    >
                      {track.title}
                    </Link>
                    {artists !== byAlbum && <span className="block truncate text-[13px] text-quiet">{artists}</span>}
                  </td>
                  <td className="px-1">
                    <TrackScore
                      title={track.title}
                      score={track.score}
                      onSave={(score) => action.mutate({ mbid: track.mbid, title: track.title, change: { score } })}
                    />
                  </td>
                  <td className="px-2 text-sm text-quiet tabular-nums max-sm:hidden">{formatLength(track.length)}</td>
                  <td>
                    <button
                      type="button"
                      aria-pressed={track.favorite}
                      aria-label={t(track.favorite ? 'music.unfavorite' : 'music.favorite', { title: track.title })}
                      onClick={() =>
                        action.mutate({ mbid: track.mbid, title: track.title, change: { favorite: !track.favorite } })
                      }
                      className="grid size-11 place-items-center rounded-full text-quiet hover:bg-control aria-pressed:text-ink"
                    >
                      <Heart size={16} aria-hidden="true" fill={track.favorite ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                </tr>
              )
            })}
        </tbody>
      ))}
    </table>
  )
}

/** A nota de uma faixa na lista: um botão que abre as estrelas. */
function TrackScore({ title, score, onSave }: { title: string; score: number | null; onSave: (score: number) => void }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={t('music.scoreOf', { title })}
        onClick={() => setOpen(true)}
        className="flex h-11 min-w-14 items-center justify-center gap-1 rounded-lg text-sm font-semibold tabular-nums hover:bg-control"
      >
        <Star size={14} aria-hidden="true" fill={score === null ? 'none' : 'currentColor'} />
        {score === null ? '–' : formatScore(score, i18n.language)}
      </button>
      {open && (
        <ScorePopover
          label={t('music.scoreOf', { title })}
          value={score}
          anchor={button}
          onSave={(next) => {
            setOpen(false)
            onSave(next)
          }}
          onClose={() => setOpen(false)}
          onReturnFocus={() => button.current?.focus()}
        />
      )}
    </>
  )
}
