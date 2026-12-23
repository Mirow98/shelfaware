import { Tv } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TitleInfo } from '../../app/titleData'
import { yamtrackUrl } from '../../app/yamtrack'

type Providers = NonNullable<TitleInfo['providers']>

export function WatchProviders({ providers }: { providers: Providers }) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="where-to-watch" className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
      <h2 id="where-to-watch" className="flex items-center gap-2.5 text-lg font-bold">
        <Tv size={20} aria-hidden="true" />
        {t('title.whereToWatch')}
      </h2>
      {providers.region === null ? (
        <a href={yamtrackUrl('/settings/preferences')} className="flex h-11 items-center font-semibold underline">
          {t('title.chooseRegion')}
        </a>
      ) : providers.services.length === 0 ? (
        <p className="text-quiet">{t('title.noServices')}</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2">
            {providers.services.map((service) => (
              <li key={service.name} className="flex min-h-10 items-center gap-2.5 rounded-lg bg-panel py-1.5 pr-3.5 pl-2">
                {service.logo && (
                  <img src={service.logo} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-7 rounded" />
                )}
                <span className="text-sm font-semibold">{service.name}</span>
                <span className="text-sm text-quiet">
                  {service.kinds.map((kind) => t(`title.offer.${kind}`)).join(', ')}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-quiet">{t('title.justWatch')}</p>
        </>
      )}
    </section>
  )
}
