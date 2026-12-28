// O que o TMDB diz de um episódio; cada bloco só aparece com algo dentro.
import { ExternalLink, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useEpisodeCredits } from '../../app/episodePage'
import { formatNumber } from '../../app/format'
import type { Identity } from '../../app/titleData'
import { formatScore } from '../title'
import { Cast } from './Cast'
import { Gallery } from './Gallery'

const CREW = ['directors', 'writers', 'storyboard', 'animation'] as const

type Props = {
  identity: Identity
  code: string
  name: string
  /** A imagem que a página já mostra, para não repetir. */
  shown: string | null
}

/** O nome do arquivo: o mesmo desenho vem em vários tamanhos. */
const file = (address: string) => address.slice(address.lastIndexOf('/') + 1)

export function EpisodeCredits({ identity, code, name, shown }: Props) {
  const { t, i18n } = useTranslation()
  const { data } = useEpisodeCredits(identity, code)
  if (!data) return null

  const crew = CREW.filter((block) => data[block].length > 0)
  const pictures = data.pictures.filter((picture) => !shown || file(picture.large) !== file(shown))
  const anything = data.score !== null || crew.length || data.guests.length || pictures.length || data.videos.length
  if (!anything) return null

  return (
    <div className="flex flex-col gap-7">
      {data.score !== null && (
        <p className="flex items-center gap-3 self-start rounded-lg bg-panel px-4 py-2.5">
          <Globe size={20} aria-hidden="true" />
          <span>
            <span className="block text-xl font-bold">{formatScore(data.score, i18n.language)}</span>
            <span className="block text-xs text-soft">
              {t('episodePage.publicScore')}, {t('title.votes', { n: formatNumber(data.votes, i18n.language) })}
            </span>
          </span>
        </p>
      )}
      {crew.length > 0 && (
        <section aria-labelledby="crew" className="flex flex-col gap-3">
          <h2 id="crew" className="text-lg font-bold">
            {t('episodePage.crew')}
          </h2>
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
            {crew.map((block) => (
              <div key={block} className="rounded-lg bg-panel p-3">
                <dt className="text-[13px] text-quiet">{t(`episodePage.${block}`)}</dt>
                <dd className="text-sm font-semibold break-words">{data[block].join(', ')}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {data.guests.length > 0 && (
        <section aria-labelledby="guests" className="flex flex-col gap-3">
          <h2 id="guests" className="text-lg font-bold">
            {t('episodePage.guests')}
          </h2>
          {/* A foto é de quem atua: o nome dele vem primeiro, também num anime. */}
          <Cast cast={data.guests} source={null} media="tv" />
        </section>
      )}
      {(pictures.length > 0 || data.videos.length > 0) && <Gallery gallery={{ videos: data.videos, pictures }} name={name} />}
      {data.source_url && (
        <a
          href={data.source_url}
          target="_blank"
          rel="noreferrer"
          className="flex h-11 items-center gap-2 self-start text-sm text-quiet underline underline-offset-4 hover:text-ink"
        >
          <ExternalLink size={16} aria-hidden="true" />
          {t('episodePage.onTmdb')}
        </a>
      )}
    </div>
  )
}
