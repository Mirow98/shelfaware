// A página de um episódio: o que ele é, quando foi visto e o que a pessoa diz dele.
import { Link, useParams } from '@tanstack/react-router'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Heart } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useEpisodePage, useSaveEpisode, type EpisodePage } from '../app/episodePage'
import { formatDay } from '../app/format'
import { useUnwatchAnimeEpisode, useUnwatchEpisode, useWatchAnimeEpisode, useWatchEpisode } from '../app/recording'
import { formatMinutes } from '../app/record'
import { HttpError } from '../app/session'
import { useTitleData, type Identity } from '../app/titleData'
import { useDelayed } from '../app/useDelayed'
import { NoteField } from '../components/card/NoteField'
import { ScoreField } from '../components/card/ScoreField'
import { Notice } from '../components/states'
import { EpisodeCredits } from '../components/title/EpisodeCredits'
import type { Title } from '../components/title'
import { BackButton } from '../components/title/BackButton'
import { EpisodeDates } from '../components/title/EpisodeRow'
import { useAskWhen } from '../components/title/useAskWhen'

export function EpisodeRoute() {
  const { media, source, id, code } = useParams({ from: '/titulo/$media/$source/$id/episodio/$code' })
  const identity = { media_type: media, source, media_id: id }
  const { t, i18n } = useTranslation()
  const page = useEpisodePage(identity, code, i18n.language)
  const slow = useDelayed(!page.data && !page.isError)

  if (page.data) {
    // Outro episódio, outro estado: rascunhos e diálogos recomeçam.
    return <Page key={`${media}/${source}/${id}/${code}`} identity={identity} code={code} data={page.data} />
  }
  if (page.isError) {
    const missing = page.error instanceof HttpError && page.error.status === 404
    return (
      <div className="px-4 pt-20 md:px-7">
        <Notice role="alert" message={t(missing ? 'episodePage.notFound' : 'episodePage.failed')}>
          {missing ? (
            <BackButton />
          ) : (
            <button type="button" onClick={() => void page.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
              {t('common.retry')}
            </button>
          )}
        </Notice>
      </div>
    )
  }
  return (
    <div role="status" className="px-4 pt-20 md:px-7">
      {slow && <p className="text-quiet">{t('common.loading')}</p>}
    </div>
  )
}

type PageProps = { identity: Identity; code: string; data: EpisodePage }

function Page({ identity, code, data }: PageProps) {
  const { t, i18n } = useTranslation()
  const { episode, record } = data
  const save = useSaveEpisode(identity, code, i18n.language)
  const own = useTitleData(identity).data
  const title = own?.title ?? null

  const numbered = t('episode.number', { n: episode.number })
  const name = episode.title || numbered
  const where = [
    data.season === null ? null : data.season === 0 ? t('title.specials') : t('title.season', { n: data.season }),
    episode.special !== null ? t('episodePage.special') : numbered,
  ]
    .filter(Boolean)
    .join(' · ')
  const facts = [
    episode.air_date
      ? t(episode.released ? 'episode.aired' : 'episode.airs', { date: formatDay(episode.air_date, i18n.language) })
      : t('episode.noDate'),
    episode.runtime_minutes ? formatMinutes(episode.runtime_minutes, t) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const colors = title?.colors
  const background = colors
    ? `color-mix(in srgb, ${colors.accent} 14%, color-mix(in srgb, ${colors.background} 22%, var(--color-sidebar)))`
    : 'var(--color-panel)'
  const accent = colors ? `color-mix(in srgb, ${colors.accent} 75%, white)` : 'var(--color-ink)'
  const to = { media: identity.media_type, source: identity.source, id: identity.media_id }

  return (
    <article>
      <div style={{ background, borderBottom: `7px solid ${accent}` }} className="px-4 pt-2 pb-5 md:px-7 md:pt-20">
        {/* No computador a barra de cima já tem o "Voltar". */}
        <div className="-ml-2 md:hidden">
          <BackButton labelled={false} />
        </div>
        <Link
          to="/titulo/$media/$source/$id"
          params={to}
          search={{ tab: 'episodes', season: data.season ?? undefined }}
          className="flex w-fit max-w-full items-center gap-3 rounded-lg underline-offset-4 hover:underline"
        >
          {data.image && (
            <img src={data.image} alt="" referrerPolicy="no-referrer" className="h-18 w-12 flex-none rounded-md object-cover" />
          )}
          <span className="min-w-0 font-semibold break-words">{data.title}</span>
        </Link>
        <h1 className="mt-4 text-3xl leading-tight font-extrabold break-words [font-stretch:80%] md:text-4xl">{name}</h1>
        <p className="mt-1.5 font-semibold text-soft">{where}</p>
        <p className="mt-0.5 text-sm text-soft">{facts}</p>
      </div>

      <div className="grid items-start gap-x-10 gap-y-6 px-4 py-5 md:px-7 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex w-full max-w-180 min-w-0 flex-col gap-4">
          {data.failed && (
            <p className="text-sm text-quiet">{t(identity.media_type === 'anime' ? 'episode.tvdbFailed' : 'episodePage.sourceFailed')}</p>
          )}
          {episode.image && (
            <img src={episode.image} alt="" referrerPolicy="no-referrer" className="aspect-video w-full rounded-xl object-cover" />
          )}
          {episode.overview && <p className="leading-relaxed text-soft">{episode.overview}</p>}
        </div>

        <aside className="flex w-full max-w-180 min-w-0 flex-col gap-6">
          <Viewings
            title={title}
            data={data}
            code={where}
            name={name}
            trackTime={own?.track_time ?? false}
          />
          {record && data.can_record && (
            <>
              <div className="flex items-start gap-2">
                <ScoreField value={record.score} onChange={(score) => save({ score })} className="flex-1" />
                <button
                  type="button"
                  aria-pressed={record.favorite}
                  aria-label={t('card.favorite')}
                  title={t('card.favorite')}
                  onClick={() => save({ favorite: !record.favorite })}
                  className="grid size-12 flex-none place-items-center rounded-lg bg-white/10 hover:bg-white/15"
                >
                  <Heart size={20} aria-hidden="true" fill={record.favorite ? 'currentColor' : 'none'} />
                </button>
              </div>
              <NoteField
                key={record.note}
                note={record.note}
                label={t('music.note')}
                saveLabel={t('music.saveNote')}
                onSave={(note) => save({ note })}
              />
            </>
          )}
        </aside>

        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <nav aria-label={t('episodePage.neighbours')} className="flex justify-between gap-3">
            {data.previous ? (
              <Neighbour params={{ ...to, code: data.previous }} label={t('episodePage.previous')} back />
            ) : (
              <span />
            )}
            {data.next && <Neighbour params={{ ...to, code: data.next }} label={t('episodePage.next')} />}
          </nav>
          <EpisodeCredits identity={identity} code={code} name={name} shown={episode.image} />
          {/* Os termos do TheTVDB pedem o link onde os dados dele aparecem. */}
          {data.source_url && (
            <a href={data.source_url} target="_blank" rel="noreferrer" className="self-start text-sm text-quiet underline">
              {t('episode.tvdbCredit')}
            </a>
          )}
        </div>
      </div>
    </article>
  )
}

type NeighbourProps = {
  params: { media: string; source: string; id: string; code: string }
  label: string
  back?: boolean
}

function Neighbour({ params, label, back }: NeighbourProps) {
  return (
    <Link
      to="/titulo/$media/$source/$id/episodio/$code"
      params={params}
      // Passar de um em um não enche o histórico: "Voltar" sai do episódio.
      replace
      className="flex h-11 items-center gap-1.5 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected"
    >
      {back && <ChevronLeft size={18} aria-hidden="true" />}
      {label}
      {!back && <ChevronRight size={18} aria-hidden="true" />}
    </Link>
  )
}

type ViewingsProps = {
  title: Title | null
  data: EpisodePage
  /** "Temporada 2 · Episódio 4", para as perguntas. */
  code: string
  name: string
  trackTime: boolean
}

/** As vezes que foi visto, e marcar, rever, corrigir a data e desmarcar. */
function Viewings({ title, data, code, name, trackTime }: ViewingsProps) {
  const { t, i18n } = useTranslation()
  const { episode } = data
  const anime = data.media_type === 'anime'
  const [editing, setEditing] = useState(false)
  const { ask, dialog } = useAskWhen()
  const watchSeries = useWatchEpisode()
  const unwatchSeries = useUnwatchEpisode()
  const watchAnime = useWatchAnimeEpisode()
  const unwatchAnime = useUnwatchAnimeEpisode()
  const busy = watchSeries.isPending || unwatchSeries.isPending || watchAnime.isPending || unwatchAnime.isPending
  const times = episode.viewings.length
  const season = data.season ?? 0

  const watch = () => {
    if (!title || busy) return
    ask({
      heading: title.title,
      question: t(times ? 'again.whenEpisode' : 'when.episode', { code }),
      run: (date) =>
        anime
          ? watchAnime.mutate({ title, number: episode.number, special: episode.special, date })
          : watchSeries.mutate({ title, season, episode: episode.number, date }),
    })
  }
  const unwatch = () => {
    if (!title || busy) return
    if (anime) unwatchAnime.mutate({ title, number: episode.number, special: episode.special })
    else unwatchSeries.mutate({ title, season, episode: episode.number })
  }

  // Fora da biblioteca não há o que dizer nem o que fazer.
  if (!title) return null
  const quiet = 'h-11 rounded-lg bg-white/10 px-4 text-sm font-semibold hover:bg-white/15'

  return (
    <section aria-label={t('episodePage.watched')} className="flex flex-col gap-3">
      {times > 0 && (
        <div>
          <h2 className="text-sm font-semibold">
            {t('episodePage.watched')} <span className="font-normal text-quiet">{times}×</span>
          </h2>
          <ul className="mt-1 text-sm tabular-nums">
            {episode.viewings.map((viewing) => (
              <li key={viewing.id}>{viewing.end_date ? formatDay(viewing.end_date, i18n.language) : t('when.none')}</li>
            ))}
          </ul>
        </div>
      )}
      {episode.can_mark && (
        <button
          type="button"
          aria-disabled={busy}
          aria-busy={busy}
          onClick={watch}
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-ink px-5 font-bold text-sidebar aria-disabled:opacity-60"
        >
          {episode.seen ? <CalendarDays size={19} aria-hidden="true" /> : <Check size={19} aria-hidden="true" />}
          {t(episode.seen ? 'episode.again' : 'episodePage.mark')}
        </button>
      )}
      {times > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing(true)} className={quiet}>
            {t('episode.editDate')}
          </button>
          <button type="button" aria-disabled={busy} onClick={unwatch} className={quiet}>
            {t('episode.unmark')}
          </button>
        </div>
      )}
      {dialog}
      {editing && times > 0 && (
        <EpisodeDates
          title={title}
          episode={episode}
          anime={anime}
          label={name}
          time={trackTime}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  )
}
