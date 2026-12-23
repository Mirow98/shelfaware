// O que espera uma resposta: que título é, que episódio foi, se conta de novo.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import {
  useReview,
  useTitleAnswer,
  useViewingsAnswer,
  type Doubt,
  type SyncTitle,
  type TitleViewings,
} from '../../app/sync'
import { FIELD } from '../title/fields'
import { ChooseTitle } from './ChooseTitle'
import { Found, Thumb } from './parts'
import { CARD, HEADING, matchOf, named, PRIMARY, SECONDARY } from './shared'
import { useSlice } from './useSlice'

const SUBHEADING = 'font-bold'

function DoubtCard({ title, onSearch }: { title: Doubt; onSearch: () => void }) {
  const { t } = useTranslation()
  const answer = useTitleAnswer()

  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="font-semibold break-words">{title.name}</p>
      <p className="text-sm text-quiet">
        {title.named_kind !== 'unknown' && `${t(`mediaOne.${title.named_kind === 'movie' ? 'movie' : 'tv'}`)} · `}
        {t('sync.review.waiting', { count: title.amount })}
      </p>
      <ul className="flex flex-col gap-2">
        {title.candidates.map((candidate) => (
          <li key={`${candidate.media_type}-${candidate.media_id}`} className="flex items-center gap-3">
            <Thumb image={candidate.image} />
            <Found result={candidate} />
            <button
              type="button"
              aria-label={t('sync.choose.useOf', { title: named(candidate.title, candidate.year) })}
              onClick={() =>
                answer.mutate({
                  id: title.id,
                  action: 'choose',
                  media_type: candidate.media_type,
                  media_id: candidate.media_id,
                })
              }
              className={SECONDARY}
            >
              {t('sync.choose.use')}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-label={t('sync.review.searchOf', { title: title.name })}
          onClick={onSearch}
          className={SECONDARY}
        >
          {t('sync.review.search')}
        </button>
        <button
          type="button"
          aria-label={t('sync.ignoreOf', { title: title.name })}
          onClick={() => answer.mutate({ id: title.id, action: 'ignore' })}
          className={SECONDARY}
        >
          {t('sync.ignore')}
        </button>
      </div>
    </li>
  )
}

function Doubts({ titles }: { titles: Doubt[] }) {
  const { t } = useTranslation()
  const [searching, setSearching] = useState<SyncTitle | null>(null)
  const { visible, more } = useSlice(titles, 20)

  return (
    <div className="flex flex-col gap-1">
      <h3 className={SUBHEADING}>
        {t('sync.review.which')} ({titles.length})
      </h3>
      <ul className="flex flex-col divide-y divide-board">
        {visible.map((title) => (
          <DoubtCard key={title.id} title={title} onSearch={() => setSearching(title)} />
        ))}
      </ul>
      {more}
      {searching && <ChooseTitle title={searching} onClose={() => setSearching(null)} />}
    </div>
  )
}

type Viewing = TitleViewings['viewings'][number]

/** A data e o que o serviço disse do episódio. */
function useDescribe() {
  const { t, i18n } = useTranslation()
  return (viewing: Viewing) =>
    [
      formatDay(viewing.day, i18n.language),
      viewing.season_name,
      viewing.episode_name || (viewing.episode ? `${t('sync.review.episode')} ${viewing.episode}` : ''),
    ]
      .filter(Boolean)
      .join(' · ')
}

function EpisodeRow({ title, viewing }: { title: TitleViewings; viewing: Viewing }) {
  const { t } = useTranslation()
  const describe = useDescribe()
  const answer = useViewingsAnswer()
  const [season, setSeason] = useState(viewing.season?.toString() ?? '')
  const [episode, setEpisode] = useState('')
  const name = viewing.episode_name || title.name
  const ready = season !== '' && Number(episode) >= 1

  return (
    <li className="flex flex-col gap-2 py-2">
      <p className="text-sm break-words">{describe(viewing)}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!ready) return
          answer.mutate({ action: 'episode', ids: [viewing.id], season: Number(season), episode: Number(episode) })
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="flex flex-col gap-1 text-xs text-quiet">
          {t('sync.review.season')}
          <input
            type="number"
            min={0}
            value={season}
            onChange={(event) => setSeason(event.target.value)}
            aria-label={t('sync.review.seasonOf', { title: name })}
            className={`${FIELD} !w-20`}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-quiet">
          {t('sync.review.episode')}
          <input
            type="number"
            min={1}
            value={episode}
            onChange={(event) => setEpisode(event.target.value)}
            aria-label={t('sync.review.episodeOf', { title: name })}
            className={`${FIELD} !w-20`}
          />
        </label>
        <button type="submit" disabled={!ready} className={`${PRIMARY} disabled:opacity-60`}>
          {t('sync.review.save')}
        </button>
        <button
          type="button"
          onClick={() => answer.mutate({ action: 'skip', ids: [viewing.id] })}
          className={SECONDARY}
        >
          {t('sync.review.skip')}
        </button>
      </form>
    </li>
  )
}

function Group({ title, children }: { title: TitleViewings; children: React.ReactNode }) {
  const { t } = useTranslation()
  const match = matchOf(title)

  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="font-semibold break-words">
        {title.name}
        {match && <span className="font-normal text-soft"> → {match}</span>}
      </p>
      <p className="text-sm text-quiet">{t('sync.review.waiting', { count: title.viewings.length })}</p>
      {children}
    </li>
  )
}

function Episodes({ titles }: { titles: TitleViewings[] }) {
  const { t } = useTranslation()
  const answer = useViewingsAnswer()
  const { visible, more } = useSlice(titles, 10)

  return (
    <div className="flex flex-col gap-1">
      <h3 className={SUBHEADING}>{t('sync.review.episodes')}</h3>
      <ul className="flex flex-col divide-y divide-board">
        {visible.map((title) => (
          <Group key={title.id} title={title}>
            <details>
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">{t('sync.review.answer')}</summary>
              <ul className="flex flex-col divide-y divide-board">
                {title.viewings.map((viewing) => (
                  <EpisodeRow key={viewing.id} title={title} viewing={viewing} />
                ))}
              </ul>
            </details>
            <button
              type="button"
              aria-label={t('sync.review.skipAllOf', { title: title.name })}
              onClick={() => answer.mutate({ action: 'skip', ids: title.viewings.map((one) => one.id) })}
              className={`${SECONDARY} self-start`}
            >
              {t('sync.review.skipAll')}
            </button>
          </Group>
        ))}
      </ul>
      {more}
    </div>
  )
}

function Rewatches({ titles }: { titles: TitleViewings[] }) {
  const { t } = useTranslation()
  const describe = useDescribe()
  const answer = useViewingsAnswer()
  const { visible, more } = useSlice(titles, 10)
  const ids = (title: TitleViewings) => title.viewings.map((one) => one.id)

  return (
    <div className="flex flex-col gap-2">
      <h3 className={SUBHEADING}>{t('sync.review.rewatches')}</h3>
      <p className="text-sm text-soft">{t('sync.review.rewatchesHint')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => answer.mutate({ action: 'count' })} className={SECONDARY}>
          {t('sync.review.countAll')}
        </button>
        <button type="button" onClick={() => answer.mutate({ action: 'discard' })} className={SECONDARY}>
          {t('sync.review.discardAll')}
        </button>
      </div>
      <ul className="flex flex-col divide-y divide-board">
        {visible.map((title) => (
          <Group key={title.id} title={title}>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-label={t('sync.review.countOf', { title: title.name })}
                onClick={() => answer.mutate({ action: 'count', ids: ids(title) })}
                className={SECONDARY}
              >
                {t('sync.review.count')}
              </button>
              <button
                type="button"
                aria-label={t('sync.review.discardOf', { title: title.name })}
                onClick={() => answer.mutate({ action: 'discard', ids: ids(title) })}
                className={SECONDARY}
              >
                {t('sync.review.discard')}
              </button>
            </div>
            {title.viewings.length > 1 && (
              <details>
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
                  {t('sync.review.oneByOne')}
                </summary>
                <ul className="flex flex-col gap-2">
                  {title.viewings.map((viewing) => (
                    <li key={viewing.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 break-words">{describe(viewing)}</span>
                      <button
                        type="button"
                        aria-label={t('sync.review.countOf', { title: describe(viewing) })}
                        onClick={() => answer.mutate({ action: 'count', ids: [viewing.id] })}
                        className={SECONDARY}
                      >
                        {t('sync.review.count')}
                      </button>
                      <button
                        type="button"
                        aria-label={t('sync.review.discardOf', { title: describe(viewing) })}
                        onClick={() => answer.mutate({ action: 'discard', ids: [viewing.id] })}
                        className={SECONDARY}
                      >
                        {t('sync.review.discard')}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Group>
        ))}
      </ul>
      {more}
    </div>
  )
}

function Ignored({ titles }: { titles: SyncTitle[] }) {
  const { t } = useTranslation()
  const answer = useTitleAnswer()

  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2 font-bold">
        {t('sync.review.ignored', { total: titles.length })}
      </summary>
      <ul className="flex flex-col gap-2">
        {titles.map((title) => (
          <li key={title.id} className="flex items-center gap-3 text-sm">
            <span className="min-w-0 flex-1 break-words">{title.name}</span>
            <button
              type="button"
              aria-label={t('sync.restoreOf', { title: title.name })}
              onClick={() => answer.mutate({ id: title.id, action: 'restore' })}
              className={SECONDARY}
            >
              {t('sync.restore')}
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function Review() {
  const { t } = useTranslation()
  const review = useReview()
  if (!review.data) return null
  const { titles, episodes, rewatches, ignored } = review.data
  if (!titles.length && !episodes.length && !rewatches.length && !ignored.length) return null

  return (
    <section aria-labelledby="sync-review" className={`${CARD} flex flex-col gap-4`}>
      <h2 id="sync-review" className={HEADING}>
        {t('sync.review.title')}
      </h2>
      {titles.length > 0 && <Doubts titles={titles} />}
      {episodes.length > 0 && <Episodes titles={episodes} />}
      {rewatches.length > 0 && <Rewatches titles={rewatches} />}
      {ignored.length > 0 && <Ignored titles={ignored} />}
    </section>
  )
}
