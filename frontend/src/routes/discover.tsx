// Descobrir: uma sugestão em destaque, as estantes "Para você" e o que está em alta.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAnswers, useDiscover } from '../app/discover'
import { useMedia } from '../app/media'
import { useDelayed } from '../app/useDelayed'
import { Dismissed } from '../components/discover/Dismissed'
import { Featured } from '../components/discover/Featured'
import { Ranking } from '../components/discover/Ranking'
import { BasePicker, Shelves } from '../components/discover/Shelves'
import { Notice } from '../components/states'
import { parseDiscoverSearch, type Base } from './discover-search'

export function DiscoverPage() {
  const { t } = useTranslation()
  const { media } = useMedia()
  const navigate = useNavigate()
  const forYou = useId()
  const { base = 'mixed' } = parseDiscoverSearch(useSearch({ strict: false }))
  const answers = useAnswers()
  const screen = useDiscover(media, base)
  const data = screen.data
  const slow = useDelayed(!data && !screen.isError)
  // O destaque guarda a ordem e a posição de uma mídia. Ao trocar, só recomeça
  // quando a lista da outra chega: até lá a tela ainda mostra a anterior.
  const [featuredOf, setFeaturedOf] = useState(media)
  if (!screen.isPlaceholderData && featuredOf !== media) setFeaturedOf(media)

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
                <Featured key={featuredOf} items={data.featured} answers={answers} />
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
