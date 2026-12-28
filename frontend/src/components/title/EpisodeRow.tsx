// A linha de um episódio, de série ou de anime: marcar, rever, desmarcar e corrigir a data.
import { Link } from '@tanstack/react-router'
import { CalendarDays, Check, Heart, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useDeleteEpisodeViewing, useEpisodeDate } from '../../app/recording'
import type { Episode, Identity } from '../../app/titleData'
import { formatScore, type Title } from '../title'
import { ConfirmDialog } from '../ui/confirm'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu'
import { DateInput } from './DateInput'
import { dateValue, SAVE } from './fields'
import { Reveal } from './Reveal'
import { BLUR, useSpoiler } from './spoiler'
import { useAskWhen } from './useAskWhen'

type Props = {
  /** De que título é, para o nome levar à página do episódio. */
  identity: Identity
  title: Title | null
  episode: Episode
  /** Conta como visto agora; sem dizer, basta já ter sido visto uma vez. */
  seen?: boolean
  anime?: boolean
  next: boolean
  trackTime: boolean
  busy: boolean
  /** Os nomes dos botões e das perguntas deste episódio. */
  labels: { mark: string; options: string; dates: string; watch: string; again: string }
  onWatch: (date: string | null | undefined) => void
  onUnwatch: () => void
}

const TOGGLE = 'grid size-11 flex-none place-items-center rounded-full aria-disabled:opacity-60'

export function EpisodeRow({ identity, title, episode, seen: told, anime, next, trackTime, busy, labels, onWatch, onUnwatch }: Props) {
  const { t, i18n } = useTranslation()
  const [editing, setEditing] = useState(false)
  const { ask, dialog } = useAskWhen()
  const times = episode.viewings.length
  const seen = told ?? times > 0
  const { blurred, reveal } = useSpoiler(!seen && episode.image !== null)
  const named = episode.title || t('episode.number', { n: episode.number })

  let meta = episode.air_date
    ? t(episode.released ? 'episode.aired' : 'episode.airs', { date: formatDay(episode.air_date, i18n.language) })
    : t('episode.noDate')
  if (times > 1) meta = t('title.seenTimes', { count: times })
  else if (times === 1) {
    const date = episode.viewings[0].end_date
    meta = date ? t('episode.seenOn', { date: formatDay(date, i18n.language) }) : t('episode.seen')
  }

  const record = () => {
    if (!title || busy) return
    ask({ heading: title.title, question: times ? labels.again : labels.watch, run: onWatch })
  }
  const Icon = times ? Check : CalendarDays

  return (
    <li className={`flex items-center gap-3 rounded-xl p-2 ${next ? 'bg-panel ring-2 ring-ink/70' : ''}`}>
      <div className={`relative aspect-video w-24 flex-none overflow-hidden rounded-md bg-panel md:w-38 ${episode.can_mark ? '' : 'opacity-50'}`}>
        {episode.image && (
          <img src={episode.image} alt="" loading="lazy" referrerPolicy="no-referrer" className={`size-full object-cover ${blurred ? BLUR : ''}`} />
        )}
        {blurred && <Reveal onClick={reveal} />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">
          <Link
            to="/titulo/$media/$source/$id/episodio/$code"
            params={{ media: identity.media_type, source: identity.source, id: identity.media_id, code: episode.code }}
            className="underline-offset-4 hover:underline focus-visible:underline"
          >
            <span className="mr-2 text-quiet">{episode.number}</span>
            {named}
          </Link>
        </p>
        {episode.overview && <p className="line-clamp-2 text-sm text-soft">{episode.overview}</p>}
        {/* Numa linha estreita, a nota e o coração descem em vez de apertar a data. */}
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-quiet">
          <span className="flex min-w-0 items-center gap-1.5">
            <Icon size={13} aria-hidden="true" className="flex-none" />
            {meta}
          </span>
          {episode.score !== null && (
            <span className="flex items-center gap-1 text-soft">
              <Star size={13} aria-hidden="true" fill="currentColor" />
              <span className="sr-only">{t('title.yourScore')}</span>
              {formatScore(episode.score, i18n.language)}
            </span>
          )}
          {episode.favorite && (
            <span className="text-soft">
              <Heart size={13} aria-hidden="true" fill="currentColor" />
              <span className="sr-only">{t('card.favorite')}</span>
            </span>
          )}
        </p>
      </div>
      {title && !seen && episode.can_mark && (
        <button
          type="button"
          aria-label={labels.mark}
          aria-disabled={busy}
          aria-busy={busy}
          onClick={record}
          className={`${TOGGLE} ring-2 ring-selected hover:bg-control`}
        >
          <Check size={20} aria-hidden="true" />
        </button>
      )}
      {title && seen && (
        <MenuRoot>
          <MenuTrigger aria-label={labels.options} aria-busy={busy} className={`${TOGGLE} bg-ink text-sidebar`}>
            <Check size={20} aria-hidden="true" />
          </MenuTrigger>
          <MenuContent>
            {episode.can_mark && <MenuItem onSelect={record}>{t('episode.again')}</MenuItem>}
            <MenuItem onSelect={() => setEditing(true)}>{t('episode.editDate')}</MenuItem>
            <MenuItem onSelect={() => !busy && onUnwatch()}>{t('episode.unmark')}</MenuItem>
          </MenuContent>
        </MenuRoot>
      )}
      {dialog}
      {title && editing && times > 0 && (
        <EpisodeDates
          title={title}
          episode={episode}
          anime={anime}
          label={labels.dates}
          time={trackTime}
          onClose={() => setEditing(false)}
        />
      )}
    </li>
  )
}

type DatesProps = { title: Title; episode: Episode; anime?: boolean; label: string; time: boolean; onClose: () => void }

/** A data de cada vez que o episódio foi visto, para corrigir ou excluir. */
export function EpisodeDates({ title, episode, anime, label: heading, time, onClose }: DatesProps) {
  const { t } = useTranslation()
  const remove = useDeleteEpisodeViewing(anime)
  const [removing, setRemoving] = useState<number | null>(null)
  const last = episode.viewings.length === 1

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel title={title.title} description={heading} closeLabel={t('common.close')}>
        <ul className="flex flex-col gap-3">
          {episode.viewings.map((viewing, index) => {
            const label = t('edit.viewing', { n: episode.viewings.length - index })
            return (
              <DateForm
                key={viewing.id}
                title={title}
                anime={anime}
                id={viewing.id}
                value={dateValue(viewing.end_date, time)}
                time={time}
                label={label}
                onDelete={() => !remove.isPending && setRemoving(viewing.id)}
              />
            )
          })}
        </ul>
        <ConfirmDialog
          open={removing !== null}
          title={t('edit.deleteTitle')}
          description={t(last ? 'edit.deleteLastEpisode' : 'edit.deleteEpisode')}
          confirm={t('edit.delete')}
          cancel={t('common.cancel')}
          closeLabel={t('common.close')}
          onConfirm={() => remove.mutate({ title, id: removing! }, { onSuccess: last ? onClose : undefined })}
          onClose={() => setRemoving(null)}
        />
      </DialogPanel>
    </DialogRoot>
  )
}

type DateFormProps = {
  title: Title
  anime?: boolean
  id: number
  value: string
  time: boolean
  label: string
  onDelete: () => void
}

function DateForm({ title, anime, id, value, time, label, onDelete }: DateFormProps) {
  const { t } = useTranslation()
  const save = useEpisodeDate(anime)
  const [date, setDate] = useState(value)
  return (
    <li>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!save.isPending) save.mutate({ title, id, end_date: date || null })
        }}
        noValidate
        className="flex flex-col gap-2"
      >
        <DateInput label={label} time={time} value={date} onChange={setDate} />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onDelete}
            aria-label={t('edit.deleteOf', { viewing: label })}
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold hover:bg-control"
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('edit.delete')}
          </button>
          <button type="submit" aria-disabled={save.isPending} className={SAVE}>
            {t('edit.save')}
          </button>
        </div>
      </form>
    </li>
  )
}
