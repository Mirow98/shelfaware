// Os episódios de um anime, com os especiais exibidos no período desta temporada.
import { CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnwatchAnimeEpisode, useWatchAnimeEpisode, useWatchAnimeReleased } from '../../app/recording'
import { useAnimeEpisodes, type AnimeEpisode, type Identity } from '../../app/titleData'
import type { Title } from '../title'
import { Notice } from '../states'
import { Chip } from '../ui/chip'
import { ConfirmDialog } from '../ui/confirm'
import { EpisodeRow } from './EpisodeRow'

const BLOCK = 100
const LIST = 'grid gap-2 xl:grid-cols-2 xl:gap-x-5'

type Props = { mediaId: string; title: Title | null; trackTime: boolean }

export function AnimeEpisodes({ mediaId, title, trackTime }: Props) {
  const { t, i18n } = useTranslation()
  const list = useAnimeEpisodes(mediaId, i18n.language)
  const identity = { media_type: 'anime', source: 'mal', media_id: mediaId }
  const all = useWatchAnimeReleased()
  const [confirming, setConfirming] = useState(false)
  // Sem escolha, o bloco do próximo episódio.
  const [chosen, setChosen] = useState<number | null>(null)

  if (list.isError) {
    return (
      <Notice role="alert" message={t('episode.failed')}>
        <button type="button" onClick={() => list.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
          {t('common.retry')}
        </button>
      </Notice>
    )
  }
  if (!list.data) {
    return (
      <p role="status" className="text-quiet">
        {t('common.loading')}
      </p>
    )
  }

  const { episodes, specials, next, failed, source_url } = list.data
  const missing = episodes.filter((one) => one.released && !one.seen).length
  const block = chosen ?? Math.floor(((next ?? 1) - 1) / BLOCK)
  const shown = episodes.slice(block * BLOCK, (block + 1) * BLOCK)

  return (
    <div className="flex flex-col gap-4">
      {title && missing > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            aria-disabled={all.isPending}
            onClick={() => !all.isPending && setConfirming(true)}
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-soft hover:bg-control aria-disabled:opacity-60"
          >
            <CheckCheck size={17} aria-hidden="true" />
            {all.isPending ? t('card.saving') : t('episode.all')}
          </button>
          <ConfirmDialog
            open={confirming}
            title={title.title}
            description={t('episode.allConfirm', { count: missing })}
            confirm={t('episode.allButton', { count: missing })}
            cancel={t('common.cancel')}
            closeLabel={t('common.close')}
            onConfirm={() => all.mutate({ title })}
            onClose={() => setConfirming(false)}
          />
        </div>
      )}
      {failed && <p className="text-sm text-quiet">{t('episode.tvdbFailed')}</p>}
      {episodes.length > BLOCK && (
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t('episode.blocks')}>
          {Array.from({ length: Math.ceil(episodes.length / BLOCK) }, (_, index) => (
            <Chip key={index} on={index === block} onClick={() => setChosen(index)}>
              {index * BLOCK + 1}–{Math.min((index + 1) * BLOCK, episodes.length)}
            </Chip>
          ))}
        </div>
      )}
      <ul className={LIST}>
        {shown.map((episode) => (
          <Row
            key={episode.number}
            identity={identity}
            title={title}
            episode={episode}
            next={episode.number === next}
            trackTime={trackTime}
          />
        ))}
      </ul>
      {specials.length > 0 && (
        <section aria-labelledby="anime-specials" className="flex flex-col gap-3">
          <h2 id="anime-specials" className="text-lg font-bold">
            {t('title.specials')}
          </h2>
          <ul className={LIST}>
            {specials.map((episode) => (
              <Row
                key={episode.special}
                identity={identity}
                title={title}
                episode={episode}
                next={false}
                trackTime={trackTime}
              />
            ))}
          </ul>
        </section>
      )}
      {/* Os termos do TheTVDB pedem o link onde os dados dele aparecem. */}
      {source_url && (
        <a href={source_url} target="_blank" rel="noreferrer" className="self-start text-sm text-quiet underline">
          {t('episode.tvdbCredit')}
        </a>
      )}
    </div>
  )
}

type RowProps = { identity: Identity; title: Title | null; episode: AnimeEpisode; next: boolean; trackTime: boolean }

function Row({ identity, title, episode, next, trackTime }: RowProps) {
  const { t } = useTranslation()
  const watch = useWatchAnimeEpisode()
  const unwatch = useUnwatchAnimeEpisode()
  const { number: n, special } = episode
  const name = episode.title || t('episode.number', { n })
  const code = t('episode.number', { n })
  const labels =
    special === null
      ? {
          mark: t('episode.mark', { n }),
          options: t('episode.options', { n }),
          dates: t('episode.datesOf', { n }),
          watch: t('when.number', { n }),
          again: t('again.whenEpisode', { code }),
        }
      : {
          mark: t('episode.markSpecial', { name }),
          options: t('episode.optionsSpecial', { name }),
          dates: t('episode.datesOfSpecial', { name }),
          watch: t('when.episode', { code: name }),
          again: t('again.whenEpisode', { code: name }),
        }

  return (
    <EpisodeRow
      identity={identity}
      title={title}
      episode={episode}
      seen={episode.seen}
      anime
      next={next}
      trackTime={trackTime}
      busy={watch.isPending || unwatch.isPending}
      labels={labels}
      onWatch={(date) => title && watch.mutate({ title, number: n, special, date })}
      onUnwatch={() => title && unwatch.mutate({ title, number: n, special })}
    />
  )
}
