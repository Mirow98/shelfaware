import { useTranslation } from 'react-i18next'
import { useCatalogue } from '../../app/catalogue'
import { HttpError, useMe } from '../../app/session'
import { useDelayed } from '../../app/useDelayed'
import type { MediaType } from '../../routes/library-search'
import { MediaIcon } from '../icons'
import { ShelfGrid } from '../shelf/ShelfGrid'
import { Notice } from '../states'
import { Chip } from '../ui/chip'
import { CatalogueCard } from './CatalogueCard'

type Props = {
  /** A mídia escolhida no topo, ou 'all'. */
  media: string
  type: MediaType | undefined
  query: string
  onType: (type: MediaType) => void
}

export function OnlineResults({ media, type, query, onType }: Props) {
  const { t } = useTranslation()
  const me = useMe()
  const enabled = me.media_types as MediaType[]
  // Com "Todas" no topo, começa pelo tipo buscado da última vez.
  const chosen =
    media !== 'all'
      ? (media as MediaType)
      : ([type, me.last_search_type as MediaType].find((one) => one && enabled.includes(one)) ?? enabled[0])

  const search = useCatalogue(chosen, query)
  const results = search.data?.pages.flatMap((page) => page.results)
  const slow = useDelayed(!!query && !search.data && !search.isError)
  const provider = search.error instanceof HttpError ? search.error.provider : undefined

  return (
    <>
      {media === 'all' && (
        <div role="group" aria-label={t('online.type')} className="flex flex-wrap gap-2">
          {enabled.map((one) => (
            <Chip key={one} on={one === chosen} onClick={() => onType(one)}>
              <MediaIcon type={one} size={15} />
              {t(`media.${one}`)}
            </Chip>
          ))}
        </div>
      )}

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
