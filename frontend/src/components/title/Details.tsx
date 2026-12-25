import { Link } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useMedia } from '../../app/media'
import { formatMinutes } from '../../app/record'
import type { TitleInfo } from '../../app/titleData'
import { yamtrackUrl } from '../../app/yamtrack'
import type { Title } from '../title'

const LINK = 'flex h-11 items-center gap-2 rounded-lg bg-panel px-4 text-sm font-semibold hover:bg-control'

export function Details({ media, info, title }: { media: string; info: TitleInfo; title: Title | null }) {
  const { t, i18n } = useTranslation()
  const made = (kind: 'studios' | 'developers' | 'publishers') =>
    info[kind].length > 0 && <Companies kind={kind} names={info[kind]} media={media} />
  const rows: [string, ReactNode][] = [
    ['release', info.release_date && formatDay(info.release_date, i18n.language)],
    ['airing', info.airing_status],
    ['format', info.format],
    ['runtime', info.runtime_minutes ? formatMinutes(info.runtime_minutes, t) : null],
    ['genres', info.genres.join(', ')],
    ['studios', made('studios')],
    ['developers', made('developers')],
    ['publishers', made('publishers')],
    ['platforms', info.platforms.join(', ')],
    ['languages', info.languages.join(', ')],
    ['country', info.country],
  ]
  const links = [
    ...(info.source_url ? [{ name: info.source_name, url: info.source_url }] : []),
    ...info.external_links,
  ].filter((link) => link.url.startsWith('https://'))

  return (
    <div className="flex flex-col gap-5">
      <dl className="grid max-w-3xl grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2.5 text-[15px]">
        {rows
          .filter(([, value]) => value)
          .map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-quiet">{t(`title.detail.${key as 'release'}`)}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
      </dl>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.url}>
            <a href={link.url} target="_blank" rel="noreferrer" className={LINK}>
              <ExternalLink size={16} aria-hidden="true" />
              {link.name}
            </a>
          </li>
        ))}
        {title && (
          <li>
            <a href={yamtrackUrl(title.yamtrack_url)} className={LINK}>
              <ExternalLink size={16} aria-hidden="true" />
              {t('common.openInYamtrack')}
            </a>
          </li>
        )}
      </ul>
    </div>
  )
}

/** Cada nome abre a biblioteca com o que há de quem fez este título. */
function Companies({ kind, names, media }: { kind: 'studios' | 'developers' | 'publishers'; names: string[]; media: string }) {
  const { t } = useTranslation()
  const { setMedia } = useMedia()
  return names.map((name, index) => (
    <Fragment key={name}>
      {index > 0 && ', '}
      <Link
        to="/biblioteca"
        search={{ [kind]: [name] }}
        aria-label={t('title.openCompany', { name })}
        onClick={() => setMedia(media)}
        className="underline decoration-quiet underline-offset-4 hover:decoration-ink"
      >
        {name}
      </Link>
    </Fragment>
  ))
}
