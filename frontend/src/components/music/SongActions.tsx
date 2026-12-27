// As ações de uma música sobre a capa: as dos outros cards, e "ouvi" num clique.
import { Link } from '@tanstack/react-router'
import { Music } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HoldLists, useTrack, useTrackAction, type Song, type TrackChange } from '../../app/music'
import { useRefreshLibrary } from '../../app/changes'
import { HttpError } from '../../app/session'
import { CoverBar } from '../card/CoverBar'
import { ScoreField } from '../card/ScoreField'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { artistText, useArtistName } from './artistNames'
import { FavoriteButton, HearButton, SongRecord, StatusPair } from './SongRecord'

const ROW = 'flex h-11 flex-none items-center gap-3 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

export function SongActions({ song }: { song: Song }) {
  const { t } = useTranslation()
  const name = useArtistName()
  const action = useTrackAction(song)
  const refresh = useRefreshLibrary()
  const [open, setOpen] = useState(false)
  const isOpen = useRef(false)
  const changed = useRef(false)
  const heard = song.status === 'Completed'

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

  const change = (what: TrackChange) => action.mutate({ kind: 'change', change: what })

  return (
    <DialogRoot open={open} onOpenChange={show}>
      <CoverBar
        name={song.title}
        favorite={song.favorite}
        score={song.score}
        onFavorite={() => change({ favorite: !song.favorite })}
        onScore={(score) => change({ score })}
        heard={{
          label: t(heard ? 'music.heardAgainOf' : 'music.heardOf', { title: song.title }),
          done: heard,
          busy: action.isPending,
          onHear: action.hear,
        }}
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

/** Tudo da própria música; o álbum tem a página dele. */
function SongPanel({ song }: { song: Song }) {
  const { t } = useTranslation()
  const action = useTrackAction(song)
  // A lista espera o painel fechar: o que ele mostra vem da própria música.
  const query = useTrack(song.mbid)
  const track = query.data

  if (!track) {
    if (!query.isError) {
      return (
        <p role="status" className="animate-pulse text-sm text-quiet">
          {t(query.failureCount ? 'music.retrying' : 'common.loading')}
        </p>
      )
    }
    const busy = query.error instanceof HttpError && query.error.status === 503
    return (
      <div role="alert" className="flex flex-col items-start gap-2 text-sm">
        {t(busy ? 'music.busy' : 'music.loadFailed')}
        <button type="button" onClick={() => void query.refetch()} className={ROW}>
          {t('common.retry')}
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="flex gap-2">
        <HearButton track={track} action={action} className="flex-1" />
        <FavoriteButton track={track} action={action} />
      </div>
      <StatusPair track={track} action={action} />
      <ScoreField value={track.score} onChange={(score) => action.mutate({ kind: 'change', change: { score } })} />
      <SongRecord track={track} action={action} />
      <Link to="/musica/faixa/$mbid" params={{ mbid: song.mbid }} className={ROW}>
        <Music size={18} aria-hidden="true" />
        {t('music.openSong')}
      </Link>
    </>
  )
}
