import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSongPages, type SongStatus } from '../../app/music'
import { useDelayed } from '../../app/useDelayed'
import type { LibrarySearch } from '../../routes/library-search'
import { Notice } from '../states'
import { Chip } from '../ui/chip'
import { SONG_STATUSES } from './song'
import { SongCard } from './SongCard'

const BUTTON = 'flex h-11 flex-none items-center gap-2 rounded-lg px-4 text-sm font-semibold'

type Props = {
  search: LibrarySearch
  update: (change: Partial<LibrarySearch>) => void
  onClear: () => void
  field: ReactNode
}

/** A biblioteca com "Músicas" no topo: só músicas, achadas por nome, artista ou álbum. */
export function MusicLibrary({ search, update, onClear, field }: Props) {
  const { t } = useTranslation()
  // O endereço pode trazer um status que só as outras mídias têm.
  const chosen = SONG_STATUSES.filter((status) => search.status?.includes(status))
  const status = chosen.length ? chosen : undefined
  const pages = useSongPages({ q: search.q, status, favorite: search.fav, scored: search.scored })
  const first = pages.data?.pages[0]
  const songs = pages.data?.pages.flatMap((page) => page.results)
  const narrowed = !!(search.q || status || search.fav || search.scored)
  const slow = useDelayed(!pages.data && !pages.isError)
  const toggle = (one: SongStatus) => update({ status: chosen.includes(one) ? undefined : [one] })
  const online = (
    <button type="button" onClick={() => update({ online: true })} className={`${BUTTON} bg-ink text-sidebar`}>
      {t('music.searchCatalogue')}
    </button>
  )

  return (
    <>
      <div className="flex gap-2">{field}</div>
      <div className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="mr-auto font-bold">
          {first &&
            (narrowed
              ? t('music.songsOf', { total: first.total, all: first.library_total })
              : t('music.songs', { count: first.total }))}
        </p>
        <Chip on={!!search.fav} onClick={() => update({ fav: search.fav ? undefined : true })}>
          {t('music.favorites')}
        </Chip>
        <Chip on={!!search.scored} onClick={() => update({ scored: search.scored ? undefined : true })}>
          {t('music.scored')}
        </Chip>
        {SONG_STATUSES.map((one) => (
          <Chip key={one} on={chosen.includes(one)} onClick={() => toggle(one)}>
            {t(one === 'Planning' ? 'music.wanted' : 'music.heardMany')}
          </Chip>
        ))}
        {narrowed && (
          <button type="button" onClick={onClear} className={`${BUTTON} text-soft hover:bg-control`}>
            <X size={16} aria-hidden="true" />
            {t('library.clear')}
          </button>
        )}
      </div>

      {pages.isError && !songs ? (
        <Notice role="alert" message={t('library.error')}>
          <button type="button" onClick={() => void pages.refetch()} className={`${BUTTON} bg-ink text-sidebar`}>
            {t('common.retry')}
          </button>
        </Notice>
      ) : first?.total === 0 ? (
        <Notice message={t(first.library_total === 0 ? 'music.empty' : 'music.noMatch')}>{online}</Notice>
      ) : (
        (songs || slow) && (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-y-6 md:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">
            {songs?.map((song) => (
              <li key={song.mbid} className="min-w-0">
                <SongCard song={song} />
              </li>
            ))}
          </ul>
        )
      )}

      {pages.hasNextPage && !pages.isPlaceholderData && (
        <button
          type="button"
          disabled={pages.isFetchingNextPage}
          onClick={() => void pages.fetchNextPage()}
          className={`${BUTTON} self-center bg-control`}
        >
          {t(pages.isFetchingNextPage ? 'common.loading' : 'library.more')}
        </button>
      )}
    </>
  )
}
