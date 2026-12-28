// Os episódios de uma temporada por vez: marcar, rever, desmarcar e corrigir a data.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { CheckCheck, ExternalLink, Layers, Star } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnwatchEpisode, useWatchEpisode, useWatchReleased } from '../../app/recording'
import { useSaveSeasonScore } from '../../app/episodePage'
import { useSeason, type Episode, type Identity, type Season, type TitleData, type TitleInfo } from '../../app/titleData'
import { yamtrackUrl } from '../../app/yamtrack'
import { ScoreField } from '../card/ScoreField'
import type { Title } from '../title'
import { Notice } from '../states'
import { Chip } from '../ui/chip'
import { ConfirmDialog } from '../ui/confirm'
import { AverageNote } from './AverageNote'
import { EpisodeRow } from './EpisodeRow'

type Props = {
  identity: Identity
  title: Title | null
  seasons: TitleInfo['seasons']
  upNext: TitleInfo['up_next']
  trackTime: TitleData['track_time']
}

export function Episodes({ identity, title, seasons, upNext, trackTime }: Props) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { season: asked } = useSearch({ from: '/titulo/$media/$source/$id' })
  // Fixada na chegada: marcar o último episódio não troca de temporada sozinho.
  const [first] = useState(
    () =>
      upNext?.season ??
      (seasons.find((one) => one.number > 0 && one.watched < one.episodes) ?? seasons[0]).number,
  )
  const current = seasons.some((one) => one.number === asked) ? asked! : first
  const name = (number: number) => (number === 0 ? t('title.specials') : t('title.season', { n: number }))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t('episode.seasons')}>
        {seasons.map((season) => {
          const Icon = season.number === 0 ? Star : Layers
          return (
            <Chip
              key={season.number}
              on={season.number === current}
              onClick={() =>
                void navigate({
                  to: '.',
                  search: (before) => ({ ...before, season: season.number }),
                  replace: true,
                  resetScroll: false,
                })
              }
            >
              <Icon size={16} aria-hidden="true" />
              {name(season.number)}
              <span className="font-normal opacity-80">
                {title
                  ? t('title.watchedOf', { n: season.watched, total: season.episodes })
                  : t('title.episodes', { count: season.episodes })}
              </span>
            </Chip>
          )
        })}
      </div>
      <SeasonEpisodes
        key={current}
        identity={identity}
        title={title}
        number={current}
        name={name(current)}
        next={upNext?.season === current ? upNext.episode : null}
        trackTime={trackTime}
      />
    </div>
  )
}

type SeasonProps = {
  identity: Identity
  title: Title | null
  number: number
  name: string
  next: number | null
  trackTime: boolean
}

function SeasonEpisodes({ identity, title, number, name, next, trackTime }: SeasonProps) {
  const { t } = useTranslation()
  const season = useSeason(identity, number)
  const all = useWatchReleased()
  const [confirming, setConfirming] = useState(false)

  if (season.isError) {
    return (
      <Notice role="alert" message={t('episode.failed')}>
        <button type="button" onClick={() => season.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
          {t('common.retry')}
        </button>
      </Notice>
    )
  }
  if (!season.data) {
    return (
      <p role="status" className="text-quiet">
        {t('common.loading')}
      </p>
    )
  }

  const { episodes, orphans } = season.data
  const missing = episodes.filter((one) => one.released && one.viewings.length === 0).length

  return (
    <>
      {title && <SeasonScore identity={identity} season={season.data} />}
      {title && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {missing > 0 && (
            <button
              type="button"
              aria-disabled={all.isPending}
              onClick={() => !all.isPending && setConfirming(true)}
              className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-soft hover:bg-control aria-disabled:opacity-60"
            >
              <CheckCheck size={17} aria-hidden="true" />
              {all.isPending ? t('card.saving') : t('episode.all')}
            </button>
          )}
          <a
            href={yamtrackUrl(`${title.yamtrack_url}/season/${number}`)}
            aria-label={t('title.openSeason', { season: name })}
            title={t('common.openInYamtrack')}
            className="grid size-11 place-items-center rounded-full hover:bg-control"
          >
            <ExternalLink size={18} aria-hidden="true" />
          </a>
          <ConfirmDialog
            open={confirming}
            title={name}
            description={t('episode.allConfirm', { count: missing })}
            confirm={t('episode.allButton', { count: missing })}
            cancel={t('common.cancel')}
            closeLabel={t('common.close')}
            onConfirm={() => all.mutate({ title, season: number })}
            onClose={() => setConfirming(false)}
          />
        </div>
      )}
      <ul className="grid gap-2 xl:grid-cols-2 xl:gap-x-5">
        {episodes.map((episode) => (
          <Row
            key={episode.number}
            identity={identity}
            title={title}
            season={number}
            episode={episode}
            next={episode.number === next}
            trackTime={trackTime}
          />
        ))}
      </ul>
      {orphans.length > 0 && <Orphans orphans={orphans} />}
    </>
  )
}

/** A nota da temporada: a dada, e ao lado a média dos episódios (spec 0030). */
function SeasonScore({ identity, season }: { identity: Identity; season: Season }) {
  const save = useSaveSeasonScore(identity, season.number)
  if (!season.can_score && !season.average) return null
  return (
    <div className="w-full max-w-[24rem] rounded-lg bg-black/30 px-4 py-2.5">
      {season.can_score && <ScoreField value={season.score} onChange={save} />}
      <AverageNote average={season.average} />
    </div>
  )
}

type RowProps = { identity: Identity; title: Title | null; season: number; episode: Episode; next: boolean; trackTime: boolean }

function Row({ identity, title, season, episode, next, trackTime }: RowProps) {
  const { t } = useTranslation()
  const watch = useWatchEpisode()
  const unwatch = useUnwatchEpisode()
  const n = episode.number
  const code = t('title.code', { season, episode: n })

  return (
    <EpisodeRow
      identity={identity}
      title={title}
      episode={episode}
      next={next}
      trackTime={trackTime}
      busy={watch.isPending || unwatch.isPending}
      labels={{
        mark: t('episode.mark', { n }),
        options: t('episode.options', { n }),
        dates: t('episode.datesOf', { n }),
        watch: t('when.episode', { code }),
        again: t('again.whenEpisode', { code }),
      }}
      onWatch={(date) => title && watch.mutate({ title, season, episode: n, date })}
      onUnwatch={() => title && unwatch.mutate({ title, season, episode: n })}
    />
  )
}

/** Vistos que o provedor já não lista: o registro continua à vista. */
function Orphans({ orphans }: { orphans: { number: number; viewings: { id: number }[] }[] }) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-col gap-1 text-sm text-quiet">
      {orphans.map((one) => (
        <li key={one.number}>{t('episode.orphan', { n: one.number, count: one.viewings.length })}</li>
      ))}
    </ul>
  )
}
