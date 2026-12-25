// "Em alta no mundo": pódio dos três primeiros e a lista até o décimo.
import { BookmarkPlus, Check, Heart, LayoutGrid, TrendingUp } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { keyOf, MODES, SUGGESTED, useRanking, type Answers, type Mode, type Ranked, type SuggestedMedia } from '../../app/discover'
import { useDelayed } from '../../app/useDelayed'
import { useMe } from '../../app/session'
import { CoverLink } from '../CoverLink'
import { genreName } from '../dashboard/genreNames'
import { MediaIcon } from '../icons'
import { Poster } from '../Poster'
import { formatScore } from '../title'
import { Chip } from '../ui/chip'
import { useReplyWithNotice } from './useReplyWithNotice'

const MODE_ICONS = { all: TrendingUp, taste: Heart, genres: LayoutGrid }
const MARKS = {
  Planning: 'planned',
  Owned: null,
  Wanted: null,
  'In progress': 'watching',
  Completed: 'seen',
  Paused: 'paused',
  Dropped: 'dropped',
} as const

export function Ranking({ media, answers }: { media: string; answers: Answers }) {
  const { t, i18n } = useTranslation()
  const heading = useId()
  const me = useMe()
  const types = SUGGESTED.filter((type) => me.media_types.includes(type))
  const [tab, setTab] = useState<SuggestedMedia>(types[0] ?? 'movie')
  const [mode, setMode] = useState<Mode>('all')
  // Os gêneros mudam de uma mídia para outra: cada uma guarda os seus.
  const [chosen, setChosen] = useState<Partial<Record<SuggestedMedia, string[]>>>({})
  // A mídia escolhida no topo decide a aba.
  const fixed = types.find((type) => type === media)
  const shown = fixed ?? tab
  const genres = chosen[shown] ?? []
  const ranking = useRanking(shown, mode, genres)
  const data = ranking.data
  const slow = useDelayed(!data && !ranking.isError)

  const toggle = (genre: string) =>
    setChosen({ ...chosen, [shown]: genres.includes(genre) ? genres.filter((one) => one !== genre) : [...genres, genre] })

  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' })
  const podium = data?.results.slice(0, 3) ?? []
  const rest = data?.results.slice(3) ?? []

  return (
    <section aria-labelledby={heading} className="@container min-w-0 rounded-2xl bg-panel p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={heading} className="text-xl leading-[26px] font-bold">
          {t('discover.ranking')}
          <span className="ml-2 text-[13px] font-normal text-quiet">{t(`discover.source.${shown}`)}</span>
        </h2>
        <div role="group" aria-label={t('discover.filter')} className="flex flex-wrap gap-1">
          {MODES.map((one) => {
            const Icon = MODE_ICONS[one]
            return (
              <Chip key={one} on={mode === one} onClick={() => setMode(one)}>
                <Icon size={15} aria-hidden="true" />
                {t(`discover.mode.${one}`)}
              </Chip>
            )
          })}
        </div>
      </div>

      <div className="mt-2.5 flex min-h-11 flex-wrap items-center gap-x-5 gap-y-2">
        <div role="group" aria-label={t('discover.rankingMedia')} className="flex flex-wrap gap-1">
          {types.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={shown === type}
              disabled={!!fixed && fixed !== type}
              onClick={() => setTab(type)}
              className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold hover:bg-control disabled:opacity-40 aria-pressed:bg-ink aria-pressed:text-sidebar md:h-9"
            >
              <MediaIcon type={type} size={15} />
              {t(`media.${type}`)}
            </button>
          ))}
        </div>
        {mode === 'taste' && data && (
          <p className="text-sm text-soft">
            {data.taste.length
              ? t(shown === 'game' ? 'discover.youLikeGames' : 'discover.youLike', {
                  list: list.format(data.taste.map((name) => genreName(name, i18n.language))),
                })
              : t('discover.noTaste')}
          </p>
        )}
        {mode === 'genres' && data && (
          <div role="group" aria-label={t('discover.genres')} className="flex flex-wrap gap-1.5">
            {data.genres.map((genre) => (
              <Chip key={genre} on={genres.includes(genre)} onClick={() => toggle(genre)}>
                {genreName(genre, i18n.language)}
              </Chip>
            ))}
          </div>
        )}
      </div>

      <div aria-busy={ranking.isPlaceholderData} className={`mt-3 min-h-[372px] ${ranking.isPlaceholderData ? 'opacity-60' : ''}`}>
        {ranking.isError && !data ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-24 text-center text-soft">
            <p>{t('discover.rankingError')}</p>
            <button type="button" onClick={() => void ranking.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
              {t('common.retry')}
            </button>
          </div>
        ) : !data ? (
          slow && (
            <p role="status" className="py-32 text-center text-soft">
              {t('common.loading')}
            </p>
          )
        ) : !data.results.length ? (
          <p className="py-32 text-center text-[15px] text-soft">{t(data.preparing ? 'discover.preparing' : 'discover.noRank')}</p>
        ) : (
          <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-start @3xl:gap-6">
            <ul className="grid min-w-0 grid-cols-3 gap-2 @3xl:flex-[0_1_600px] @3xl:gap-3.5">
              {podium.map((title) => (
                <Podium key={keyOf(title)} title={title} answers={answers} />
              ))}
            </ul>
            <ol className="min-w-0 @3xl:flex-1">
              {rest.map((title) => (
                <Row key={keyOf(title)} title={title} answers={answers} />
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  )
}

/** O que a pessoa já tem do título e, sem nada, o botão de pôr na fila. */
function useOwn(title: Ranked, answers: Answers) {
  const { t, i18n } = useTranslation()
  const reply = useReplyWithNotice(answers)
  const answered = answers.replies.get(keyOf(title))
  // A resposta vale antes de o ranking ser relido.
  const status = title.status ?? (answered === 'planned' ? 'Wanted' : answered === 'seen' ? 'Completed' : null)
  const game = title.media_type === 'game'

  let mark: string | null = null
  if (status) {
    const kind = MARKS[status]
    // Os dois à parte da fila se chamam como o próprio status.
    mark = kind
      ? t(game && (kind === 'watching' || kind === 'seen') ? `discover.mark.${kind}Game` : `discover.mark.${kind}`)
      : t(`status.${status}`, { context: title.media_type })
    if (title.score !== null) mark += ` · ★ ${formatScore(title.score, i18n.language).replace(/[.,]0$/, '')}`
  }
  const info = [title.year, title.genres[0] && genreName(title.genres[0], i18n.language)].filter(Boolean).join(' · ')
  const want = t('status.Wanted', { context: title.media_type })

  return { mark, info, want, add: () => void reply(title, { kind: 'planned' }) }
}

function Info({ mark, info, className }: { mark: string | null; info: string; className: string }) {
  return <span className={`block truncate ${mark ? 'text-ink' : 'text-quiet'} ${className}`}>{mark ?? info}</span>
}

function Podium({ title, answers }: { title: Ranked; answers: Answers }) {
  const { t } = useTranslation()
  const { mark, info, want, add } = useOwn(title, answers)

  return (
    <li className="min-w-0">
      <CoverLink item={title} label={t('discover.podium', { n: title.position, title: title.title })} className="block overflow-hidden rounded-t-lg">
        <Poster title={title} />
      </CoverLink>
      <div aria-hidden="true" className="h-1.5 bg-board" />
      <div className="mt-2 flex flex-col gap-0.5 @xl:flex-row @xl:items-start @xl:gap-2.5">
        <span aria-hidden="true" className="flex-none text-3xl leading-[34px] font-extrabold @xl:text-[46px] @xl:leading-[46px]">
          {title.position}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs leading-4 font-bold @xl:text-sm @xl:leading-5" title={title.title}>
            {title.title}
          </span>
          <Info mark={mark} info={info} className="text-[11px] leading-4 @xl:text-xs @xl:leading-[18px]" />
        </span>
      </div>
      {!mark && (
        <button
          type="button"
          aria-label={`${want}: ${title.title}`}
          onClick={add}
          className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-control px-1 text-[13px] font-semibold hover:bg-selected md:h-10"
        >
          <BookmarkPlus size={16} aria-hidden="true" className="flex-none" />
          <span className="truncate">{want}</span>
        </button>
      )}
    </li>
  )
}

function Row({ title, answers }: { title: Ranked; answers: Answers }) {
  const { mark, info, want, add } = useOwn(title, answers)

  return (
    <li className="flex h-[60px] items-center gap-2.5 border-t border-control first:border-t-0 @xl:gap-3.5 @3xl:h-[53px]">
      <span className="w-6 flex-none text-right text-lg font-extrabold">{title.position}</span>
      <CoverLink item={title} className="block w-8 flex-none overflow-hidden rounded-sm">
        {/* Pequena demais para o título da capa desenhada: fica só a imagem. */}
        <span className="block [&_[data-testid=drawn-cover]]:invisible">
          <Poster title={title} bare />
        </span>
      </CoverLink>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 font-semibold" title={title.title}>
          {title.title}
        </span>
        <Info mark={mark} info={info} className="text-xs leading-[18px]" />
      </span>
      {mark ? (
        <span aria-hidden="true" className="grid size-11 flex-none place-items-center text-quiet @3xl:size-10">
          <Check size={17} />
        </span>
      ) : (
        <button
          type="button"
          aria-label={`${want}: ${title.title}`}
          title={want}
          onClick={add}
          className="grid size-11 flex-none place-items-center rounded-full bg-control hover:bg-selected @3xl:size-10"
        >
          <BookmarkPlus size={17} aria-hidden="true" />
        </button>
      )}
    </li>
  )
}
