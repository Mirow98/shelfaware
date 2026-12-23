// Descobrir: uma sugestão em destaque, as estantes "Para você" e o que está em alta.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useAnswers, useDiscover, useDiscoverPage } from '../app/discover'
import { useMedia } from '../app/media'
import { useDelayed } from '../app/useDelayed'
import { Complete } from '../components/discover/Complete'
import { Decide } from '../components/discover/Decide'
import { Dismissed } from '../components/discover/Dismissed'
import { Featured } from '../components/discover/Featured'
import { Ranking } from '../components/discover/Ranking'
import { BasePicker, Shelves } from '../components/discover/Shelves'
import { useFeaturedKey } from '../components/discover/useFeatured'
import { Notice } from '../components/states'
import { parseDiscoverSearch, type Base } from './discover-search'

export function DiscoverPage() {
  const { t } = useTranslation()
  const { media } = useMedia()
  const navigate = useNavigate()
  const forYou = useId()
  const { base = 'mixed' } = parseDiscoverSearch(useSearch({ strict: false }))
  const answers = useAnswers()
  const { page, renew } = useDiscoverPage()
  const screen = useDiscover(media, base, page)
  const data = screen.data
  const slow = useDelayed(!data && !screen.isError)
  const featured = useFeaturedKey(media, page, screen.isPlaceholderData)

  const pick = (next: Base) =>
    void navigate({
      to: '/descobrir',
      search: { base: next === 'mixed' ? undefined : next },
      replace: true,
      resetScroll: false,
    })

  return (
    <div className="flex flex-col gap-6 px-3 py-4 md:px-7">
      {data ? (
        !data.supported ? (
          <Notice message={t('discover.unsupported')} />
        ) : (
          <>
            {data.preparing ? (
              <div role="status">
                <Notice message={t('discover.preparing')} />
              </div>
            ) : (
              <>
                <div className="flex min-w-0 flex-wrap gap-6">
                  <div className="min-w-0 flex-[999_1_560px]">
                    <Featured
                      key={featured}
                      items={data.featured}
                      answers={answers}
                      onRenew={data.renewable ? renew : undefined}
                      renewing={screen.isPlaceholderData}
                    />
                  </div>
                  <div className="min-w-0 flex-[1_0_300px]">
                    <Decide media={media} />
                  </div>
                </div>
                <Complete cards={data.complete} answers={answers} />
                <section aria-labelledby={forYou} className="flex min-w-0 flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <h2 id={forYou} className="text-xl leading-[26px] font-bold">
                      {t('discover.forYou')}
                    </h2>
                    <div className="order-last w-full min-w-0 md:order-none md:w-auto md:flex-1">
                      <BasePicker picked={base} onPick={pick} />
                    </div>
                    <div className="ml-auto">
                      <Dismissed titles={data.dismissed} answers={answers} />
                    </div>
                  </div>
                  <div
                    aria-busy={screen.isPlaceholderData}
                    className={`flex min-w-0 flex-col gap-4 ${screen.isPlaceholderData ? 'opacity-60' : ''}`}
                  >
                    <Shelves shelves={data.shelves} answers={answers} />
                  </div>
                </section>
              </>
            )}
            <Ranking media={media} answers={answers} />
          </>
        )
      ) : screen.isError ? (
        <Notice role="alert" message={t('discover.error')}>
          <button
            type="button"
            onClick={() => void screen.refetch()}
            className="flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar"
          >
            {t('common.retry')}
          </button>
        </Notice>
      ) : (
        slow && (
          <div role="status" className="h-[364px] animate-pulse rounded-2xl bg-panel">
            <span className="sr-only">{t('common.loading')}</span>
          </div>
        )
      )}
    </div>
  )
}
