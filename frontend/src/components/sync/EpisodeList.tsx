// A lista em que se escolhe o episódio: da própria série, por temporada, de um
// anime da mesma história ou de outro título achado na busca.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useEpisodes, useSyncSearch, type Episode, type EpisodeSource } from '../../app/sync'
import { FIELD } from '../title/fields'
import { Chip } from '../ui/chip'
import { episodeCode } from './episodeCode'
import { Found, Thumb } from './parts'
import { named, PRIMARY, SECONDARY } from './shared'
import { useSlice } from './useSlice'

export type Show = { source: EpisodeSource; media_id: string; title: string }

const SEARCHED = ['tv', 'anime'] as const
const keyOf = (show: Pick<Show, 'source' | 'media_id'>) => `${show.source}:${show.media_id}`

export function Still({ image }: { image: string | null }) {
  if (!image) return <div aria-hidden="true" className="aspect-video w-24 flex-none rounded bg-control" />
  return <img src={image} alt="" loading="lazy" className="aspect-video w-24 flex-none rounded object-cover" />
}

/** "Outra série ou anime": a busca que acrescenta um título às opções. */
function Other({ name, anime, onFound }: { name: string; anime: boolean; onFound: (show: Show) => void }) {
  const { t } = useTranslation()
  const [media, setMedia] = useState<(typeof SEARCHED)[number]>('tv')
  const [text, setText] = useState(name)
  const [query, setQuery] = useState('')
  const search = useSyncSearch(media, query)

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-panel p-3">
      {anime && (
        <div role="group" aria-label={t('sync.choose.type')} className="flex gap-2">
          {SEARCHED.map((type) => (
            <Chip key={type} on={media === type} onClick={() => setMedia(type)}>
              {t(`media.${type}`)}
            </Chip>
          ))}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setQuery(text.trim())
        }}
        className="flex gap-2"
      >
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('sync.picker.otherName')}
          className={FIELD}
        />
        <button type="submit" className={PRIMARY}>
          {t('sync.choose.search')}
        </button>
      </form>
      {search.isFetching && <p className="text-sm text-quiet">{t('sync.choose.searching')}</p>}
      {search.isError && (
        <p role="alert" className="text-sm">
          {t('sync.choose.failed')}
        </p>
      )}
      {search.data?.length === 0 && <p className="text-sm text-quiet">{t('sync.choose.nothing')}</p>}
      <ul className="flex flex-col gap-2">
        {search.data?.map((result) => (
          <li key={result.media_id} className="flex items-center gap-3">
            <Thumb image={result.image} />
            <Found result={result} />
            <button
              type="button"
              aria-label={t('sync.picker.listOf', { title: named(result.title, result.year) })}
              onClick={() =>
                onFound({
                  source: media === 'anime' ? 'mal' : 'tmdb',
                  media_id: result.media_id,
                  title: result.title,
                })
              }
              className={SECONDARY}
            >
              {t('sync.picker.list')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Props = {
  /** A série do título, sempre a primeira opção. */
  own: Show
  anime: boolean
  /** O que começa aberto: a sugestão, quando há. */
  start: Episode | null
  /** Sem sugestão, a temporada de que o serviço falou. */
  season: number | null
  onPick: (episode: Episode, following: Episode[]) => void
}

export function EpisodeList({ own, anime, start, season: said, onPick }: Props) {
  const { t } = useTranslation()
  const [others, setOthers] = useState<Show[]>([])
  const [shown, setShown] = useState<Pick<Show, 'source' | 'media_id'>>(start ?? own)
  const [season, setSeason] = useState(start ? (start.season ?? undefined) : (said ?? undefined))
  const [searching, setSearching] = useState(false)
  const [text, setText] = useState('')
  // Os anime da mesma história vêm com a lista da própria série.
  const home = useEpisodes('tmdb', own.media_id, shown.source === 'tmdb' && shown.media_id === own.media_id ? season : undefined)
  const list = useEpisodes(shown.source, shown.media_id, shown.source === 'tmdb' ? season : undefined)

  const offered = [own, ...(home.data?.related ?? []), ...others]
  const shows = offered.filter((show, index) => offered.findIndex((one) => keyOf(one) === keyOf(show)) === index)
  const all = list.data && keyOf(list.data) === keyOf(shown) ? list.data.episodes : []
  const wanted = text.trim().toLocaleLowerCase()
  const found = all.filter(
    (one) => !wanted || one.name.toLocaleLowerCase().includes(wanted) || String(one.number) === wanted,
  )
  const { visible, more } = useSlice(found, 50)
  const open = (show: Show) => {
    setShown(show)
    setSeason(undefined)
    setText('')
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-bg p-3">
      <div role="group" aria-label={t('sync.picker.from')} className="flex flex-wrap gap-2">
        {shows.map((show) => (
          <Chip key={keyOf(show)} on={keyOf(show) === keyOf(shown)} onClick={() => open(show)}>
            {show.title}
          </Chip>
        ))}
        <Chip on={searching} onClick={() => setSearching(!searching)}>
          {t('sync.picker.other')}
        </Chip>
      </div>
      {searching && (
        <Other
          name={own.title}
          anime={anime}
          onFound={(show) => {
            setOthers([...others, show])
            open(show)
            setSearching(false)
          }}
        />
      )}
      {!!list.data?.seasons.length && (
        <div role="group" aria-label={t('sync.picker.season')} className="flex flex-wrap gap-2">
          {list.data.seasons.map((one) => (
            <Chip key={one.number} on={one.number === list.data.season} onClick={() => setSeason(one.number)}>
              {one.name || t('sync.picker.seasonNumber', { number: one.number })}
            </Chip>
          ))}
        </div>
      )}
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('sync.picker.find')}
        placeholder={t('sync.picker.find')}
        className={FIELD}
      />
      {list.isError ? (
        <p role="alert" className="text-sm font-semibold">
          {t('sync.picker.failed')}{' '}
          <button type="button" onClick={() => void list.refetch()} className="underline">
            {t('common.retry')}
          </button>
        </p>
      ) : list.isPending ? (
        <p className="text-sm text-quiet">{t('common.loading')}</p>
      ) : !found.length ? (
        <p className="text-sm text-quiet">{t('sync.picker.none')}</p>
      ) : (
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {visible.map((one) => (
            <li key={one.number}>
              <button
                type="button"
                // Os seguintes, para quem pede que a ordem continue.
                onClick={() => onPick(one, all.slice(all.indexOf(one) + 1))}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg p-1 text-left hover:bg-control"
              >
                <Still image={one.image} />
                <span className="min-w-0 flex-1 text-sm break-words">
                  <span className="block font-semibold">{episodeCode(t, one)}</span>
                  {one.name && <span className="block text-soft">{one.name}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {more}
    </div>
  )
}
