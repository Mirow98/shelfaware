// Que episódio é cada registro de um título (spec 0025): o que o serviço disse,
// o que se sugere e porquê, e a lista para trocar. Nada é gravado sem confirmar.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useMe } from '../../app/session'
import {
  useTitleViewings,
  useViewingsAnswer,
  type Episode,
  type PickViewing,
} from '../../app/sync'
import { Badge } from './Badge'
import { episodeCode } from './episodeCode'
import { EpisodeList, Still, type Show } from './EpisodeList'
import { PRIMARY, SECONDARY } from './shared'
import { useSlice } from './useSlice'

const SKIP = 'skip'
type Choice = Episode | typeof SKIP

/** O que o usuário decidiu; sem isso, a sugestão; sem ela, o reconhecido. */
const chosenFor = (viewing: PickViewing, picks: Record<number, Choice>) =>
  picks[viewing.id] ?? viewing.suggestion ?? viewing.current

/** O que há a gravar: o que está em dúvida e tem resposta, e o reconhecido que mudou. */
function toSave(viewings: PickViewing[], picks: Record<number, Choice>) {
  const found: { viewing: PickViewing; choice: Choice }[] = []
  for (const viewing of viewings) {
    const choice = viewing.state === 'review' ? chosenFor(viewing, picks) : picks[viewing.id]
    if (choice) found.push({ viewing, choice })
  }
  return found
}

type RowProps = {
  viewing: PickViewing
  choice: Choice | null
  /** Escolhido agora, nesta tela. */
  picked: boolean
  show: Show | null
  open: boolean
  onToggle: () => void
  onPick: (episode: Episode, following: Episode[]) => void
  onSkip: () => void
  follow: boolean
  onFollow: (follow: boolean) => void
}

function Row({ viewing, choice, picked, show, open, onToggle, onPick, onSkip, follow, onFollow }: RowProps) {
  const { t, i18n } = useTranslation()
  const me = useMe()
  const said = [
    viewing.season_name,
    viewing.episode_name || (viewing.episode ? t('sync.picker.number', { number: viewing.episode }) : ''),
  ]
    .filter(Boolean)
    .join(' · ')
  const day = viewing.day ? formatDay(viewing.day, i18n.language) : ''
  const label = [said, day].filter(Boolean).join(', ')
  const episode = choice && choice !== SKIP ? choice : null
  // Um anime completo já está na biblioteca sem apontar um episódio.
  const present = viewing.state === 'present' && !choice
  const reason = picked
    ? t('sync.picker.reason.now')
    : viewing.reason
      ? t(`sync.picker.reason.${viewing.reason}`)
      : ''

  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="text-sm break-words text-quiet">{label}</p>
      <div className="flex flex-wrap items-center gap-3">
        {episode ? (
          <>
            <Still image={episode.image} />
            <div className="min-w-40 flex-1 text-sm break-words">
              <p className="font-semibold">{episode.name || episodeCode(t, episode)}</p>
              <p className="text-soft">
                {episode.show} · {episodeCode(t, episode)}
              </p>
              {reason && <Badge tone={picked ? 'ok' : 'hint'}>{reason}</Badge>}
            </div>
          </>
        ) : (
          <p className="min-w-40 flex-1 text-sm font-semibold">
            {choice === SKIP
              ? t('sync.picker.skipped')
              : present
                ? t('sync.picker.present')
                : t(show ? 'sync.picker.which' : 'sync.picker.noList')}
          </p>
        )}
        {show && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t(open ? 'sync.picker.closeOf' : episode ? 'sync.picker.changeOf' : 'sync.picker.chooseOf', { name: label })}
            onClick={onToggle}
            className={episode || choice || present || open ? SECONDARY : PRIMARY}
          >
            {t(open ? 'common.close' : episode || choice === SKIP ? 'sync.picker.change' : 'sync.picker.choose')}
          </button>
        )}
        {(!show || open) && choice !== SKIP && (
          <button type="button" aria-label={t('sync.picker.skipOf', { name: label })} onClick={onSkip} className={SECONDARY}>
            {t('sync.picker.skip')}
          </button>
        )}
      </div>
      {open && show && (
        <>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={follow} onChange={(event) => onFollow(event.target.checked)} className="size-5" />
            {t('sync.picker.follow')}
          </label>
          <EpisodeList own={show} anime={me.media_types.includes('anime')} start={episode} season={viewing.opens_season} onPick={onPick} />
        </>
      )}
    </li>
  )
}

type Props = {
  batch: number
  title: number
  /** Só o que está em dúvida; senão, também o reconhecido de uma prévia. */
  doubtsOnly?: boolean
  onSaid: (text: string) => void
}

export function EpisodePicker({ batch, title, doubtsOnly, onSaid }: Props) {
  const { t } = useTranslation()
  const data = useTitleViewings(batch, title)
  const answer = useViewingsAnswer()
  const [picks, setPicks] = useState<Record<number, Choice>>({})
  const [opened, setOpened] = useState<number>()
  const [follow, setFollow] = useState(true)
  const viewings = (data.data?.viewings ?? []).filter((one) => !doubtsOnly || one.state === 'review')
  const { visible, more } = useSlice(viewings, 50)

  if (data.isError) {
    return (
      <p role="alert" className="text-sm font-semibold">
        {t('sync.picker.failed')}{' '}
        <button type="button" onClick={() => void data.refetch()} className="underline">
          {t('common.retry')}
        </button>
      </p>
    )
  }
  if (!data.data) return <p className="text-sm text-quiet">{t('common.loading')}</p>

  const { pickable, media_id: mediaId, matched_title: matched, name } = data.data
  const show: Show | null = pickable && mediaId ? { source: 'tmdb', media_id: mediaId, title: matched || name } : null
  const saving = toSave(viewings, picks)
  const kept = saving.filter((one) => one.choice !== SKIP).length
  // Só o que está em dúvida precisa de resposta; o reconhecido pode ficar.
  const missing = viewings.filter((one) => one.state === 'review' && !chosenFor(one, picks)).length

  const pick = (at: PickViewing, episode: Episode, following: Episode[]) => {
    const next = { ...picks, [at.id]: episode }
    if (follow) {
      const after = viewings.slice(viewings.indexOf(at) + 1)
      const unanswered = after.filter((one) => !chosenFor(one, picks))
      unanswered.slice(0, following.length).forEach((one, index) => {
        next[one.id] = following[index]
      })
    }
    setPicks(next)
    setOpened(undefined)
  }

  const send = async () => {
    const skipped = saving.filter((one) => one.choice === SKIP).map((one) => one.viewing.id)
    const chosen = saving.flatMap(({ viewing, choice }) =>
      choice === SKIP
        ? []
        : [
            {
              id: viewing.id,
              source: choice.source,
              media_id: choice.media_id,
              season: choice.season,
              episode: choice.number,
            },
          ],
    )
    onSaid(kept ? t('sync.picker.saved', { count: kept }) : t('sync.window.skipped'))
    // O que fica de fora primeiro: escolher põe a importação para trabalhar.
    if (skipped.length) await answer.mutateAsync({ action: 'skip', ids: skipped })
    if (chosen.length) await answer.mutateAsync({ action: 'pick', picks: chosen })
    setPicks({})
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y divide-board">
        {visible.map((viewing) => (
          <Row
            key={viewing.id}
            viewing={viewing}
            choice={chosenFor(viewing, picks)}
            picked={viewing.id in picks}
            show={show}
            open={opened === viewing.id}
            onToggle={() => setOpened(opened === viewing.id ? undefined : viewing.id)}
            onPick={(episode, following) => pick(viewing, episode, following)}
            onSkip={() => {
              setPicks({ ...picks, [viewing.id]: SKIP })
              setOpened(undefined)
            }}
            follow={follow}
            onFollow={setFollow}
          />
        ))}
      </ul>
      {more}
      <div className="flex flex-wrap justify-end gap-2">
        {viewings.length > 0 && (
          <button
            type="button"
            disabled={answer.isPending}
            aria-label={t('sync.review.skipAllOf', { title: name })}
            onClick={() => {
              onSaid(t('sync.window.skipped'))
              answer.mutate({ action: 'skip', ids: viewings.map((one) => one.id) })
            }}
            className={SECONDARY}
          >
            {t('sync.review.skipAll')}
          </button>
        )}
        <button
          type="button"
          disabled={answer.isPending || !!missing || !saving.length}
          // O erro já vira um aviso; a escolha fica na tela.
          onClick={() => void send().catch(() => {})}
          className={`${PRIMARY} disabled:opacity-60`}
        >
          {missing
            ? t('sync.picker.missing', { count: missing })
            : kept || !saving.length
              ? t('sync.picker.confirm', { count: kept })
              : t('sync.picker.confirmSkip')}
        </button>
      </div>
    </div>
  )
}
