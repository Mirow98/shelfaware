// Os episódios da temporada lado a lado, com o desta página maior; as setas do
// título levam ao anterior e ao próximo.
import { Link } from '@tanstack/react-router'
import { Check, ChevronLeft, ChevronRight, Star } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { EpisodePage } from '../../app/episodePage'
import { formatScore } from '../title'
import { Reveal } from './Reveal'
import { BLUR, useSpoiler } from './spoiler'

type To = { media: string; source: string; id: string }
type Sibling = EpisodePage['siblings'][number]

const ARROW = 'grid size-11 flex-none place-items-center rounded-full bg-control hover:bg-selected'
const EDGE = 'flex w-28 flex-none flex-col items-center justify-center gap-1 self-stretch rounded-lg bg-panel p-2 text-center text-sm font-semibold hover:bg-control'

/** A temporada de um código de série, "s2e14". */
const seasonOf = (code: string | null) => {
  const found = code?.match(/^s(\d+)e/)
  return found ? Number(found[1]) : null
}

export function EpisodeStrip({ to, data, current }: { to: To; data: EpisodePage; current: string }) {
  const { t } = useTranslation()
  const row = useRef<HTMLDivElement>(null)
  const { siblings, previous, next, season } = data

  // O atual à vista. Pela fileira: `scrollIntoView` moveria a página.
  useEffect(() => {
    const node = row.current
    const here = node?.querySelector<HTMLElement>('[data-start]')
    if (node && here) node.scrollLeft = here.offsetLeft - (node.clientWidth - here.offsetWidth) / 2
  }, [])

  const name =
    data.episode.special !== null || season === 0
      ? t('title.specials')
      : season === null
        ? t('episodePage.episodes')
        : t('title.season', { n: season })
  const before = seasonOf(previous) !== season ? seasonOf(previous) : null
  const after = seasonOf(next) !== season ? seasonOf(next) : null

  const arrow = (code: string | null, label: string, Icon: typeof ChevronLeft) =>
    code ? (
      <Link
        to="/titulo/$media/$source/$id/episodio/$code"
        params={{ ...to, code }}
        // Passar de um em um não enche o histórico: "Voltar" sai do episódio.
        replace
        aria-label={label}
        title={label}
        className={ARROW}
      >
        <Icon size={20} aria-hidden="true" />
      </Link>
    ) : (
      <span className={`${ARROW} opacity-40`} aria-hidden="true">
        <Icon size={20} />
      </span>
    )

  const edge = (code: string | null, of: number | null) =>
    code &&
    of !== null && (
      <li className="flex">
        <Link to="/titulo/$media/$source/$id/episodio/$code" params={{ ...to, code }} replace className={EDGE}>
          {of === 0 ? t('title.specials') : t('title.season', { n: of })}
        </Link>
      </li>
    )

  return (
    <nav aria-label={t('episodePage.neighbours')} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg font-bold">{name}</h2>
        {arrow(previous, t('episodePage.previous'), ChevronLeft)}
        {arrow(next, t('episodePage.next'), ChevronRight)}
      </div>
      {siblings.length > 0 && (
        <div ref={row} className="relative overflow-x-auto overscroll-x-contain">
          <ol className="flex w-max min-w-full items-start gap-3 p-1 pb-2">
            {edge(previous, before)}
            {siblings.map((one) => (
              <Card key={one.code} to={to} one={one} here={one.code === current} />
            ))}
            {edge(next, after)}
          </ol>
        </div>
      )}
    </nav>
  )
}

function Card({ to, one, here }: { to: To; one: Sibling; here: boolean }) {
  const { t, i18n } = useTranslation()
  const { blurred, reveal } = useSpoiler(!one.seen && one.image !== null)
  const named = one.title || t('episode.number', { n: one.number })

  return (
    <li data-start={here || undefined} className={`relative flex-none ${here ? 'w-52 md:w-64' : 'w-36 md:w-44'}`}>
      <Link
        to="/titulo/$media/$source/$id/episodio/$code"
        params={{ ...to, code: one.code }}
        replace
        aria-current={here ? 'page' : undefined}
        className="group block"
      >
        <span className={`block aspect-video overflow-hidden rounded-lg bg-panel ${here ? 'ring-3 ring-ink' : ''}`}>
          {one.image && (
            <img
              src={one.image}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className={`size-full object-cover ${blurred ? BLUR : ''}`}
            />
          )}
        </span>
        <span className="mt-1.5 line-clamp-2 text-sm font-semibold break-words group-hover:underline">
          <span className="mr-1.5 text-quiet">{one.number}</span>
          {named}
        </span>
        <span className="flex items-center gap-2 text-[13px] text-quiet">
          {one.seen && (
            <span className="flex items-center gap-1">
              <Check size={13} aria-hidden="true" />
              {t('episode.seen')}
            </span>
          )}
          {one.score !== null && (
            <span className="flex items-center gap-1 text-soft">
              <Star size={13} aria-hidden="true" fill="currentColor" />
              <span className="sr-only">{t('title.yourScore')}</span>
              {formatScore(one.score, i18n.language)}
            </span>
          )}
        </span>
      </Link>
      {/* Fora do link: um botão não vai dentro de outro controle. */}
      {blurred && <Reveal onClick={reveal} className="inset-x-0 top-0 aspect-video" />}
    </li>
  )
}
