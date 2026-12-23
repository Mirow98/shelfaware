// Temporadas e quanto de cada uma foi visto. A lista de episódios chega com a
// parte B da spec 0003; até lá, cada temporada abre no Yamtrack.
import { ExternalLink, Layers, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TitleInfo } from '../../app/titleData'
import { yamtrackUrl } from '../../app/yamtrack'
import type { Title } from '../title'

export function Seasons({ seasons, title }: { seasons: TitleInfo['seasons']; title: Title | null }) {
  const { t } = useTranslation()
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">
      {seasons.map((season) => {
        const special = season.number === 0
        const name = special ? t('title.specials') : t('title.season', { n: season.number })
        const Icon = special ? Star : Layers
        return (
          <li key={season.number} className="flex items-center gap-3 rounded-lg bg-panel p-3">
            <Icon size={20} aria-hidden="true" className="flex-none" />
            <p className="min-w-0 flex-1">
              <span className="block font-semibold">{name}</span>
              <span className="block text-sm text-quiet">
                {title
                  ? t('title.watchedOf', { n: season.watched, total: season.episodes })
                  : t('title.episodes', { count: season.episodes })}
              </span>
            </p>
            {title && (
              <a
                href={yamtrackUrl(`${title.yamtrack_url}/season/${season.number}`)}
                aria-label={t('title.openSeason', { season: name })}
                title={t('common.openInYamtrack')}
                className="grid size-11 flex-none place-items-center rounded-full hover:bg-control"
              >
                <ExternalLink size={18} aria-hidden="true" />
              </a>
            )}
          </li>
        )
      })}
    </ul>
  )
}
