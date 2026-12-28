// O seletor de um anime de várias entradas: temporadas, filmes e extras em
// fileiras de capas, e a troca de uma para outra sem sair da página (spec 0020).
import * as Tabs from '@radix-ui/react-tabs'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus, Star } from 'lucide-react'
import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdd } from '../../app/catalogue'
import { formatDay, toDay } from '../../app/format'
import { titleQuery, type AnimeEntry, type AnimeGroup } from '../../app/titleData'
import type { Status } from '../../routes/library-search'
import { AnimeMoves } from '../card/AnimeMoves'
import { Poster } from '../Poster'
import { formatScore, keyOf, type Title } from '../title'
import { SlideRow } from '../ui/SlideRow'
import { StatusIcon } from './StatusIcon'

const PARTS = ['seasons', 'films', 'extras'] as const
const MOVE = 'flex min-h-11 items-center gap-2 rounded-lg bg-control px-4 py-2 text-left text-sm font-semibold hover:bg-selected'

type Props = {
  /** Nulo quando a entrada foi separada e ficou sozinha: sobra o "Voltar". */
  group: AnimeGroup | null
  moved: boolean
  /** A entrada desta página, quando está na biblioteca. */
  title: Title | null
  current: string
}

export function AnimeParts({ group, moved, title, current }: Props) {
  const { t, i18n } = useTranslation()
  if (!group && !(moved && title)) return null

  const parts = PARTS.map((part) => ({ part, entries: group?.entries.filter((entry) => entry.part === part) ?? [] })).filter(
    (one) => one.entries.length > 0,
  )
  const here = group?.entries.find((entry) => entry.media_id === current)
  const members = new Set(group?.entries.map((entry) => entry.media_id))

  return (
    <section aria-label={t('anime.parts')} className="flex flex-col gap-3 border-b border-board bg-panel/50 px-4 py-4 md:px-7">
      {parts.length > 0 && (
        <Tabs.Root defaultValue={here?.part ?? parts[0].part} className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-2">
            <Tabs.List aria-label={t('anime.parts')} className="flex gap-1">
              {parts.map(({ part, entries }) => (
                <Tabs.Trigger
                  key={part}
                  value={part}
                  className="flex h-11 items-baseline gap-2 border-b-3 border-transparent px-3 pt-2.5 font-bold text-quiet data-[state=active]:border-ink data-[state=active]:text-ink"
                >
                  {t(`anime.${part}`)}
                  <span className="text-[13px] font-medium text-quiet">{entries.length}</span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            {group?.score != null && (
              <p className="flex items-center gap-1.5 pb-2 text-sm text-soft">
                <Star size={14} aria-hidden="true" fill="currentColor" />
                {t('anime.score')}
                <strong className="text-ink">{formatScore(group.score, i18n.language)}</strong>
                <span className="text-quiet">({t(group.averaged ? 'average.fromEpisodes' : 'anime.scoreHint')})</span>
              </p>
            )}
          </div>
          {parts.map(({ part, entries }) => (
            <Tabs.Content key={part} value={part} className="min-w-0">
              <SlideRow heading={null}>
                <ol className="flex w-max min-w-full items-stretch pt-1 pb-1">
                  {entries.map((entry, index) => (
                    <li
                      key={entry.media_id}
                      data-start={entry.media_id === current || undefined}
                      className={`flex flex-none flex-col ${entry.media_id === current ? 'w-[132px] md:w-[172px]' : 'w-[112px] md:w-[144px]'}`}
                    >
                      <Entry entry={entry} number={part === 'seasons' ? index + 1 : undefined} current={entry.media_id === current} />
                    </li>
                  ))}
                </ol>
              </SlideRow>
            </Tabs.Content>
          ))}
        </Tabs.Root>
      )}
      {title && (
        <div className="flex flex-wrap gap-2">
          <AnimeMoves
            title={title}
            grouped={!!group}
            moved={moved}
            isOwn={(other) => members.has(other.media_id) || keyOf(other) === title.id || other.id === title.id}
            className={MOVE}
          />
        </div>
      )}
    </section>
  )
}

function Entry({ entry, number, current }: { entry: AnimeEntry; number?: number; current: boolean }) {
  const { t, i18n } = useTranslation()
  const add = useAdd()
  const client = useQueryClient()
  const navigate = useNavigate()
  const identity = { media_type: entry.media_type, source: entry.source, media_id: entry.media_id }
  const params = { media: entry.media_type, source: entry.source, id: entry.media_id }
  const status = entry.status as Status | null

  // Os dados chegam antes da troca: a página não pisca, e a troca não entra no
  // histórico, para "Voltar" sair do anime.
  const choose = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    void client.prefetchQuery(titleQuery(identity)).then(() =>
      navigate({ to: '/titulo/$media/$source/$id', params, search: (before) => before, replace: true, resetScroll: false }),
    )
  }

  return (
    <article aria-current={current || undefined} className="flex h-full flex-col">
      <div className="flex h-[12rem] items-end md:h-[15.5rem]">
        <div className={`mx-[7px] min-w-0 flex-1 rounded-t ${current ? 'outline-3 outline-offset-2 outline-ink' : ''}`}>
          <Link
            to="/titulo/$media/$source/$id"
            params={params}
            replace
            resetScroll={false}
            aria-label={entry.title}
            onClick={choose}
            className={`block rounded-t ${status ? '' : 'opacity-45'}`}
          >
            <Poster title={{ media_type: 'anime', title: entry.title, image: entry.image }} />
          </Link>
        </div>
      </div>
      <div aria-hidden="true" className="h-[7px] bg-board" />
      <div className="flex flex-1 flex-col gap-1 px-[7px] pt-2">
        <p className="flex items-baseline gap-1.5">
          {number !== undefined && <span className="text-xl leading-5 font-extrabold text-quiet [font-stretch:70%]">{number}</span>}
          {/* Sem cortar cedo: o que distingue uma temporada costuma estar no fim do nome. */}
          <span className="line-clamp-4 min-w-0 text-[13px] leading-[1.15rem] font-semibold md:text-sm" title={entry.title}>
            {entry.title}
          </span>
        </p>
        <p className="text-xs text-quiet">
          {[entry.kind && entry.kind !== 'tv' && t(`anime.kind.${entry.kind as 'ova'}`, { defaultValue: '' }), when(entry, t, i18n.language)]
            .filter(Boolean)
            .join(', ')}
        </p>
        {status ? (
          <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-soft">
            <StatusIcon status={status} size={13} />
            <span>{t(`status.${status}`, { context: 'anime' })}</span>
            {entry.score != null && (
              <span
                className={`flex items-center gap-1 ${entry.averaged ? 'text-soft' : 'font-bold text-ink'}`}
                title={entry.averaged ? t('average.title') : undefined}
              >
                <Star size={12} aria-hidden="true" fill={entry.averaged ? 'none' : 'currentColor'} />
                {entry.averaged && <span className="sr-only">{t('average.title')}: </span>}
                {formatScore(entry.score, i18n.language)}
              </span>
            )}
          </p>
        ) : (
          <>
            <p className="mt-auto text-[13px] text-quiet">{t('anime.outside')}</p>
            <button
              type="button"
              aria-label={`${t('anime.add')}: ${entry.title}`}
              aria-disabled={add.isPending}
              onClick={() => !add.isPending && add.mutate({ result: { ...identity, media_type: 'anime', title: entry.title }, status: 'Planning' })}
              className="mt-0.5 flex h-11 items-center justify-center gap-1.5 rounded-lg bg-control px-2 text-sm font-semibold hover:bg-selected"
            >
              <Plus size={15} aria-hidden="true" />
              {add.isPending ? t('card.saving') : t('anime.add')}
            </button>
          </>
        )}
      </div>
    </article>
  )
}

/** O ano em que saiu ou, do que não saiu, quando sai, até onde se sabe. */
function when(entry: AnimeEntry, t: ReturnType<typeof useTranslation>['t'], language: string): string {
  const day = entry.release_date
  if (entry.out) return day?.slice(0, 4) ?? ''
  if (!day) return t('anime.notOut')
  const date =
    day.length === 10
      ? formatDay(day, language)
      : day.length === 7
        ? new Intl.DateTimeFormat(language, { month: 'short', year: 'numeric' }).format(toDay(`${day}-01`))
        : day
  return t('title.outOn', { date })
}
