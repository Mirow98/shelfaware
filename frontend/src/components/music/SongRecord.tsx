// O que a pessoa diz de uma música, na página dela e no painel do card.
import { Check, Heart, Pencil, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import type { SongStatus, TrackPage, useTrackAction } from '../../app/music'
import { TagEditor } from '../card/TagEditor'
import { StatusIcon } from '../title/StatusIcon'
import { useAskWhen } from '../title/useAskWhen'
import { SONG_STATUSES } from './song'

type Action = ReturnType<typeof useTrackAction>
type Props = { track: TrackPage; action: Action }

const FLAT = 'flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-4 text-sm font-semibold hover:bg-white/15'

/** Um clique grava que ouviu hoje; ouvida antes, é mais uma vez. */
export function HearButton({ track, action, className = '' }: Props & { className?: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-disabled={action.isPending}
      onClick={action.hear}
      className={`flex h-12 items-center justify-center gap-2 rounded-lg bg-ink px-5 font-bold text-sidebar aria-disabled:opacity-60 ${className}`}
    >
      <Check size={19} aria-hidden="true" />
      {t(track.status === 'Completed' ? 'music.heardAgain' : 'music.heardNow')}
    </button>
  )
}

export function StatusPair({ track, action }: Props) {
  const { t } = useTranslation()
  const choose = (status: SongStatus) => {
    if (status !== track.status) action.mutate({ kind: 'change', change: { status } })
  }
  return (
    <div role="group" aria-label={t('card.status')} className="flex gap-1 rounded-lg bg-white/10 p-1">
      {SONG_STATUSES.map((status) => (
        <button
          key={status}
          type="button"
          aria-pressed={track.status === status}
          onClick={() => choose(status)}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold whitespace-nowrap hover:bg-white/10 aria-pressed:bg-ink aria-pressed:text-sidebar md:h-10"
        >
          <StatusIcon status={status} />
          {t(`status.${status}`, { context: 'music' })}
        </button>
      ))}
    </div>
  )
}

export function FavoriteButton({ track, action }: Props) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-pressed={track.favorite}
      aria-label={t('card.favorite')}
      title={t('card.favorite')}
      onClick={() => action.mutate({ kind: 'change', change: { favorite: !track.favorite } })}
      className="grid size-12 flex-none place-items-center rounded-lg bg-white/10 hover:bg-white/15"
    >
      <Heart size={20} aria-hidden="true" fill={track.favorite ? 'currentColor' : 'none'} />
    </button>
  )
}

/** As datas, a anotação e as tags: só existem para quem está na biblioteca. */
export function SongRecord({ track, action }: Props) {
  const { t } = useTranslation()
  if (!track.status) return null
  return (
    <div className="flex flex-col gap-6">
      {track.hearings.length > 0 && <Hearings track={track} action={action} />}
      <Note
        key={track.note}
        note={track.note}
        onSave={(note) => action.mutate({ kind: 'change', change: { note } })}
      />
      <TagEditor
        tags={track.tags}
        onChange={(tags, message) => action.mutate({ kind: 'change', change: { tags }, message })}
      />
      <button type="button" onClick={() => action.mutate({ kind: 'remove' })} className={`${FLAT} self-start`}>
        <Trash2 size={16} aria-hidden="true" />
        {t('music.remove')}
      </button>
    </div>
  )
}

function Hearings({ track, action }: Props) {
  const { t, i18n } = useTranslation()
  const { ask, dialog } = useAskWhen()
  const icon = 'grid size-11 flex-none place-items-center rounded-full text-quiet hover:bg-control hover:text-ink'

  return (
    <section aria-label={t('music.whenHeard')}>
      <h3 className="text-sm font-semibold">
        {t('music.whenHeard')} <span className="font-normal text-quiet">{track.hearings.length}×</span>
      </h3>
      <ul className="max-h-56 overflow-y-auto">
        {track.hearings.map((hearing) => {
          const date = hearing.heard_at ? formatDay(hearing.heard_at, i18n.language) : t('when.none')
          return (
            <li key={hearing.id} className="flex items-center border-b border-board/60 last:border-0">
              <span className="flex-1 tabular-nums">{date}</span>
              <button
                type="button"
                aria-label={t('music.moveHearing', { date })}
                title={t('music.changeDate')}
                onClick={() =>
                  ask({
                    heading: track.title,
                    question: t('music.askHeard'),
                    run: (next) => action.mutate({ kind: 'move', id: hearing.id, date: next }),
                  })
                }
                className={icon}
              >
                <Pencil size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('music.removeHearing', { date })}
                title={t('music.removeDate')}
                onClick={() => action.mutate({ kind: 'unhear', id: hearing.id })}
                className={`${icon} -mr-2`}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      {dialog}
    </section>
  )
}

function Note({ note, onSave }: { note: string; onSave: (note: string) => void }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(note)
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(draft)
      }}
    >
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {t('music.note')}
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={3}
          maxLength={5000}
          className="rounded-lg bg-white/10 p-3 text-sm font-normal text-ink"
        />
      </label>
      {draft !== note && (
        <button type="submit" className="h-11 self-start rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
          {t('music.saveNote')}
        </button>
      )}
    </form>
  )
}
