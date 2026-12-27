import { useTranslation } from 'react-i18next'
import { useExtraShelf, type Section } from '../../app/home'
import { yamtrackUrl } from '../../app/yamtrack'
import type { LibrarySearch } from '../../routes/library-search'
import { Card } from '../Card'
import { isSong, merged } from '../music/song'
import { ShelfSongCard } from '../music/SongCard'
import { Shelf } from '../shelf/Shelf'
import type { Title } from '../title'
import { sectionKind, useSectionInfo } from './sectionInfo'
import { SeeAll } from './SeeAll'
import { useSectionMedia } from './useSectionMedia'

const MORE: Record<string, LibrarySearch> = {
  planned: { status: ['Planning'], sort: 'added' },
  owned: { status: ['Owned'], sort: 'added' },
  recent: { sort: 'finished' },
  favorites: { fav: true, sort: 'score' },
}

const EMPTY = {
  planned: 'home.nothingPlanned',
  owned: 'home.nothingOwned',
  recent: 'home.nothingRecent',
  favorites: 'home.nothingFavorite',
  list: 'home.nothingListed',
} as const

/** "hoje", "ontem" ou o dia, com o ano quando não é o corrente. */
function dayName(moment: string, language: string): string {
  const day = new Date(moment)
  const now = new Date()
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()) /
      86_400_000,
  )
  if (days === 0 || days === 1) return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(-days, 'day')
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    year: day.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).format(day)
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "Desejados", "Adquiridos", "Vistos recentemente", "Favoritos" ou uma lista. */
export function ExtraShelf({ section, types }: { section: Section; types: string[] }) {
  const { t, i18n } = useTranslation()
  const { media, menu, menuColumn } = useSectionMedia(types)
  const shelf = useExtraShelf(section.id, media)
  const info = useSectionInfo()(section)
  const kind = sectionKind(section.id) as keyof typeof EMPTY
  const data = shelf.data
  const Icon = info.icon

  const line = (title: Title) => {
    if (kind === 'planned' || kind === 'owned') return t('home.since', { date: dayName(title.added_at, i18n.language) })
    if (kind === 'recent' && title.finished_at) return capitalized(dayName(title.finished_at, i18n.language))
  }
  const items = data && merged(data.results, data.songs)
  const more = data && items && data.total > items.length
  const outside = data?.outside_list ?? 0

  return (
    <Shelf
      label={info.label}
      icon={<Icon size={20} aria-hidden="true" />}
      titles={items}
      failed={shelf.isError}
      onRetry={() => void shelf.refetch()}
      menu={menu}
      menuColumn={menuColumn}
      emptyMessage={t(EMPTY[kind])}
      renderCard={(title) =>
        isSong(title) ? <ShelfSongCard song={title} /> : <Card title={title} line={line(title)} />
      }
      action={
        <>
          {outside > 0 && (
            <a
              href={yamtrackUrl(`/list/${section.id.slice('list:'.length)}`)}
              aria-label={t('home.outside', { count: outside })}
              title={t('home.outside', { count: outside })}
              className="flex h-10 flex-none items-center rounded-lg px-2 text-sm text-quiet underline underline-offset-4 hover:bg-control md:px-3"
            >
              <span className="max-md:hidden">{t('home.outside', { count: outside })}</span>
              <span className="md:hidden">{t('home.outsideShort', { count: outside })}</span>
            </a>
          )}
          {more && MORE[kind] && <SeeAll media={media} count={data.total} search={MORE[kind]} />}
        </>
      }
    />
  )
}
