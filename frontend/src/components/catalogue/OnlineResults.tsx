import { useTranslation } from 'react-i18next'
import { useCatalogue } from '../../app/catalogue'
import { MUSIC } from '../../app/media'
import { HttpError, useMe } from '../../app/session'
import { useDelayed } from '../../app/useDelayed'
import type { LibrarySearch, MediaType } from '../../routes/library-search'
import { MediaIcon } from '../icons'
import { MusicSearch } from '../music/MusicSearch'
import { ShelfGrid } from '../shelf/ShelfGrid'
import { Notice } from '../states'
import { Chip } from '../ui/chip'
import { CatalogueCard } from './CatalogueCard'

type Props = {
  /** A mídia escolhida no topo, ou 'all'. */
  media: string
  type: LibrarySearch['type']
  query: string
  onType: (type: NonNullable<LibrarySearch['type']>) => void
}

export function OnlineResults({ media, type, query, onType }: Props) {
  const { t } = useTranslation()
  const me = useMe()
  const enabled = me.media_types as MediaType[]
  const kinds = [...enabled, ...(me.music ? [MUSIC as 'music'] : [])]
  // Com "Todas" no topo, começa pelo tipo buscado da última vez.
  const chosen =
    media !== 'all'
      ? (media as MediaType | 'music')
      : ([type, me.last_search_type as MediaType].find((one) => one && kinds.includes(one)) ?? kinds[0])

  return (
    <>
      {media === 'all' && (
        <div role="group" aria-label={t('online.type')} className="flex flex-wrap gap-2">
          {kinds.map((one) => (
            <Chip key={one} on={one === chosen} onClick={() => onType(one)}>
              <MediaIcon type={one} size={15} />
              {t(`media.${one}`)}
            </Chip>
          ))}
        </div>
      )}
      {chosen === MUSIC ? <MusicSearch query={query} /> : <Titles type={chosen} query={query} />}
    </>
  )
}

/** Os resultados de um tipo de título, do provedor dele. */
function Titles({ type, query }: { type: MediaType; query: string }) {
  const { t } = useTranslation()
  const search = useCatalogue(type, query)
  const results = search.data?.pages.flatMap((page) => page.results)
  const slow = useDelayed(!!query && !search.data && !search.isError)
  const provider = search.error instanceof HttpError ? search.error.provider : undefined

  return (
    <>
      {!query ? (
        <Notice message={t('online.start')} />
      ) : search.isError && !results ? (
        <Notice role="alert" message={provider ? t('online.providerFailed', { provider }) : t('online.failed')}>
          <button
            type="button"
            onClick={() => void search.refetch()}
            className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
          >
            {t('common.retry')}
          </button>
        </Notice>
      ) : (
        <>
          <p aria-live="polite" className="font-bold">
            {results && t('online.count', { count: results.length })}
          </p>
          {results?.length === 0 ? (
            <Notice message={t('online.nothing', { query })} />
          ) : (
            (results || slow) && (
              <ShelfGrid items={results} keyOf={(result) => result.media_id}>
                {(result) => <CatalogueCard result={result} />}
              </ShelfGrid>
            )
          )}
          {/* Só a pedido: cada página é uma consulta ao provedor. */}
          {search.hasNextPage && (
            <button
              type="button"
              disabled={search.isFetchingNextPage}
              onClick={() => void search.fetchNextPage()}
              className="h-11 self-center rounded-lg bg-control px-4 text-sm font-semibold"
            >
              {t(search.isFetchingNextPage ? 'common.loading' : 'library.more')}
            </button>
          )}
        </>
      )}
    </>
  )
}
