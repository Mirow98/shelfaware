// Os episódios de uma temporada por vez: marcar, rever, desmarcar e corrigir a data.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { CalendarDays, Check, CheckCheck, ExternalLink, Layers, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import {
  useDeleteEpisodeViewing,
  useEpisodeDate,
  useUnwatchEpisode,
  useWatchEpisode,
  useWatchReleased,
} from '../../app/recording'
import { useSeason, type Episode, type Identity, type TitleData, type TitleInfo } from '../../app/titleData'
import { yamtrackUrl } from '../../app/yamtrack'
import type { Title } from '../title'
import { Notice } from '../states'
import { Chip } from '../ui/chip'
import { ConfirmDialog } from '../ui/confirm'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu'
import { DateInput } from './DateInput'
import { dateValue, SAVE } from './fields'
import { WhenDialog } from './WhenDialog'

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

type RowProps = { title: Title | null; season: number; episode: Episode; next: boolean; trackTime: boolean }

const TOGGLE = 'grid size-11 flex-none place-items-center rounded-full aria-disabled:opacity-60'

function Row({ title, season, episode, next, trackTime }: RowProps) {
  const { t, i18n } = useTranslation()
  const watch = useWatchEpisode()
  const unwatch = useUnwatchEpisode()
  const [editing, setEditing] = useState(false)
  const [again, setAgain] = useState(false)
  const busy = watch.isPending || unwatch.isPending
  const times = episode.viewings.length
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
    if (title && !busy) watch.mutate({ title, season, episode: episode.number })
  }
  const Icon = times ? Check : CalendarDays

  return (
    <li className={`flex items-center gap-3 rounded-xl p-2 ${next ? 'bg-panel ring-2 ring-ink/70' : ''}`}>
      <div className={`aspect-video w-24 flex-none overflow-hidden rounded-md bg-panel md:w-38 ${episode.released ? '' : 'opacity-50'}`}>
        {episode.image && <img src={episode.image} alt="" loading="lazy" className="size-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">
          <span className="mr-2 text-quiet">{episode.number}</span>
          {named}
        </p>
        {episode.overview && <p className="line-clamp-2 text-sm text-soft">{episode.overview}</p>}
        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-quiet">
          <Icon size={13} aria-hidden="true" className="flex-none" />
          {meta}
        </p>
      </div>
      {title && times > 0 && (
        <MenuRoot>
          <MenuTrigger
            aria-label={t('episode.options', { n: episode.number })}
            aria-busy={busy}
            className={`${TOGGLE} bg-ink text-sidebar`}
          >
            <Check size={20} aria-hidden="true" />
          </MenuTrigger>
          <MenuContent>
            {episode.released && <MenuItem onSelect={() => setAgain(true)}>{t('episode.again')}</MenuItem>}
            <MenuItem onSelect={() => setEditing(true)}>{t('episode.editDate')}</MenuItem>
            <MenuItem onSelect={() => !busy && unwatch.mutate({ title, season, episode: episode.number })}>
              {t('episode.unmark')}
            </MenuItem>
          </MenuContent>
        </MenuRoot>
      )}
      {title && times === 0 && episode.released && (
        <button
          type="button"
          aria-label={t('episode.mark', { n: episode.number })}
          aria-disabled={busy}
          aria-busy={busy}
          onClick={record}
          className={`${TOGGLE} ring-2 ring-selected hover:bg-control`}
        >
          <Check size={20} aria-hidden="true" />
        </button>
      )}
      {title && again && (
        <WhenDialog
          title={title}
          question={t('again.whenEpisode', { code: t('title.code', { season, episode: episode.number }) })}
          time={trackTime}
          onConfirm={(date) => !busy && watch.mutate({ title, season, episode: episode.number, date })}
          onClose={() => setAgain(false)}
        />
      )}
      {title && editing && times > 0 && (
        <Dates title={title} episode={episode} time={trackTime} onClose={() => setEditing(false)} />
      )}
    </li>
  )
}

type DatesProps = { title: Title; episode: Episode; time: boolean; onClose: () => void }

/** A data de cada vez que o episódio foi visto, para corrigir ou excluir. */
function Dates({ title, episode, time, onClose }: DatesProps) {
  const { t } = useTranslation()
  const remove = useDeleteEpisodeViewing()
  const [removing, setRemoving] = useState<number | null>(null)
  const last = episode.viewings.length === 1

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel title={title.title} description={t('episode.datesOf', { n: episode.number })} closeLabel={t('common.close')}>
        <ul className="flex flex-col gap-3">
          {episode.viewings.map((viewing, index) => {
            const label = t('edit.viewing', { n: episode.viewings.length - index })
            return (
              <DateForm
                key={viewing.id}
                title={title}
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
  id: number
  value: string
  time: boolean
  label: string
  onDelete: () => void
}

function DateForm({ title, id, value, time, label, onDelete }: DateFormProps) {
  const { t } = useTranslation()
  const save = useEpisodeDate()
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
