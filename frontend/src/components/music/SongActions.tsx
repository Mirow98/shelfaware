// As ações de uma música sobre a capa: as mesmas dos outros cards.
import { Link } from '@tanstack/react-router'
import { Bookmark, BookmarkCheck, Disc3, Heart, Music, Trash2 } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HoldLists, useAlbum, useAlbumAction, useTrack, useTrackAction, type AlbumPage, type Song, type TrackChange } from '../../app/music'
import { useRefreshLibrary } from '../../app/changes'
import { HttpError } from '../../app/session'
import { CoverBar } from '../card/CoverBar'
import { ScoreField } from '../card/ScoreField'
import { TagEditor } from '../card/TagEditor'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { AlbumRecord } from './AlbumRecord'
import { artistText, useArtistName } from './artistNames'

const ROW = 'flex h-11 flex-none items-center gap-3 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

export function SongActions({ song }: { song: Song }) {
  const { t } = useTranslation()
  const name = useArtistName()
  const action = useTrackAction()
  const refresh = useRefreshLibrary()
  const [open, setOpen] = useState(false)
  const isOpen = useRef(false)
  const changed = useRef(false)

  // Com o painel aberto as listas esperam, como nos outros cards.
  const hold = useCallback(() => {
    if (isOpen.current) changed.current = true
    return isOpen.current
  }, [])

  const show = (next: boolean) => {
    isOpen.current = next
    setOpen(next)
    if (!next && changed.current) refresh()
    changed.current = false
  }

  const change = (what: TrackChange) => action.mutate({ mbid: song.mbid, title: song.title, change: what })

  return (
    <DialogRoot open={open} onOpenChange={show}>
      <CoverBar
        name={song.title}
        favorite={song.favorite}
        score={song.score}
        onFavorite={() => change({ favorite: !song.favorite })}
        onScore={(score) => change({ score })}
      />
      <DialogPanel
        title={song.title}
        description={[artistText(song.artists, name), song.album?.title].filter(Boolean).join(' · ')}
        closeLabel={t('common.close')}
      >
        <HoldLists.Provider value={hold}>
          <SongPanel song={song} />
        </HoldLists.Provider>
      </DialogPanel>
    </DialogRoot>
  )
}

/** O que é da música e, abaixo, o que é do álbum dela: status e datas. */
function SongPanel({ song }: { song: Song }) {
  const { t } = useTranslation()
  const action = useTrackAction()
  // A lista espera o painel fechar: o que ele mostra vem da própria música.
  const track = useTrack(song.mbid).data
  const favorite = track ? track.favorite : song.favorite
  const score = track ? track.score : song.score
  const kept = track?.kept ?? false
  const change = (what: TrackChange) => action.mutate({ mbid: song.mbid, title: song.title, change: what })
  // Só quem não veio com um álbum sai sozinha.
  const alone = !song.status && (favorite || kept || score !== null)

  return (
    <>
      <button type="button" aria-pressed={favorite} onClick={() => change({ favorite: !favorite })} className={ROW}>
        <Heart size={18} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
        {t('card.favorite')}
      </button>

      <ScoreField value={score} onChange={(next) => change({ score: next })} />

      {/* A de um álbum da biblioteca já está lá: guardar não diz nada. */}
      {(!song.status || kept) && (
        <button type="button" onClick={() => change({ kept: !kept })} className={ROW}>
          {kept ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
          {t(kept ? 'music.unkeep' : 'music.keep')}
        </button>
      )}

      <Link to="/musica/faixa/$mbid" params={{ mbid: song.mbid }} className={ROW}>
        <Music size={18} aria-hidden="true" />
        {t('music.openSong')}
      </Link>

      {alone && (
        <button type="button" onClick={() => change({ favorite: false, kept: false, score: null })} className={ROW}>
          <Trash2 size={18} aria-hidden="true" />
          {t('music.removeSong')}
        </button>
      )}

      {song.album && <SongAlbum mbid={song.album.mbid} title={song.album.title} />}
    </>
  )
}

function SongAlbum({ mbid, title }: { mbid: string; title: string }) {
  const { t } = useTranslation()
  const query = useAlbum(mbid)
  const busy = query.error instanceof HttpError && query.error.status === 503

  return (
    <section aria-label={t('music.ofAlbum', { title })} className="flex flex-col gap-3 border-t border-board pt-4">
      <Link to="/musica/album/$mbid" params={{ mbid }} className="flex items-center gap-2 font-bold hover:underline">
        <Disc3 size={18} aria-hidden="true" className="flex-none" />
        <span className="min-w-0 truncate">{t('music.ofAlbum', { title })}</span>
      </Link>
      {query.data ? (
        <AlbumActions album={query.data} />
      ) : query.isError ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          {t(busy ? 'music.busy' : 'music.loadFailed')}
          <button type="button" onClick={() => void query.refetch()} className={ROW}>
            {t('common.retry')}
          </button>
        </div>
      ) : (
        <p role="status" className="animate-pulse text-sm text-quiet">
          {t(query.failureCount ? 'music.retrying' : 'common.loading')}
        </p>
      )}
    </section>
  )
}

function AlbumActions({ album }: { album: AlbumPage }) {
  const action = useAlbumAction(album)
  return (
    <>
      <AlbumRecord album={album} />
      {album.entry && (
        <TagEditor
          tags={album.entry.tags}
          onChange={(tags, message) => action.mutate({ kind: 'change', change: { tags }, message })}
        />
      )}
    </>
  )
}
