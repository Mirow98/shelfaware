// Que episódio foi: o que o serviço disse não se achou no catálogo.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useViewingsAnswer, type TitleViewings } from '../../app/sync'
import { NumberInput } from '../ui/NumberInput'
import { matchOf, PRIMARY, SECONDARY } from './shared'

type Viewing = TitleViewings['viewings'][number]

/** A data e o que o serviço disse do episódio. */
function useDescribe() {
  const { t, i18n } = useTranslation()
  return (viewing: Viewing) =>
    [
      viewing.day && formatDay(viewing.day, i18n.language),
      viewing.season_name,
      viewing.episode_name || (viewing.episode ? `${t('sync.review.episode')} ${viewing.episode}` : ''),
    ]
      .filter(Boolean)
      .join(' · ')
}

function EpisodeRow({ title, viewing, onSaid }: { title: TitleViewings; viewing: Viewing; onSaid: () => void }) {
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
          onSaid()
          answer.mutate({ action: 'episode', ids: [viewing.id], season: Number(season), episode: Number(episode) })
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <NumberInput label={t('sync.review.season')} name={t('sync.review.seasonOf', { title: name })} value={season} onChange={setSeason} className="w-32" />
        <NumberInput
          label={t('sync.review.episode')}
          name={t('sync.review.episodeOf', { title: name })}
          value={episode}
          onChange={setEpisode}
          min={1}
          className="w-32"
        />
        <button type="submit" disabled={!ready} className={`${PRIMARY} disabled:opacity-60`}>
          {t('sync.review.save')}
        </button>
        <button
          type="button"
          onClick={() => {
            onSaid()
            answer.mutate({ action: 'skip', ids: [viewing.id] })
          }}
          className={SECONDARY}
        >
          {t('sync.review.skip')}
        </button>
      </form>
    </li>
  )
}

export function EpisodeQuestion({ title, onSaid }: { title: TitleViewings; onSaid: (text: string) => void }) {
  const { t } = useTranslation()
  const answer = useViewingsAnswer()
  const match = matchOf(title)
  // Só o último deixa a pergunta respondida.
  const one = () => {
    if (title.viewings.length === 1) onSaid(t('sync.window.answered'))
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold break-words">{title.name}</h3>
        <p className="text-sm text-quiet">
          {match && `${match} · `}
          {t('sync.review.waiting', { count: title.viewings.length })}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-board">
        {title.viewings.map((viewing) => (
          <EpisodeRow key={viewing.id} title={title} viewing={viewing} onSaid={one} />
        ))}
      </ul>
      <button
        type="button"
        aria-label={t('sync.review.skipAllOf', { title: title.name })}
        onClick={() => {
          onSaid(t('sync.window.skipped'))
          answer.mutate({ action: 'skip', ids: title.viewings.map((one) => one.id) })
        }}
        className={`${SECONDARY} self-start`}
      >
        {t('sync.review.skipAll')}
      </button>
    </div>
  )
}
