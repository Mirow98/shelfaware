// A página de um título (spec 0003). A capa e o que é da pessoa aparecem assim
// que o banco responde; o que vem do provedor chega depois.
import { useParams } from '@tanstack/react-router'
import { Globe, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../app/format'
import { HttpError } from '../app/session'
import { useTitleData, useTitleInfo, type TitleData, type TitleInfo } from '../app/titleData'
import { useDelayed } from '../app/useDelayed'
import { useMediaQuery } from '../app/useMediaQuery'
import { Poster } from '../components/Poster'
import { Notice } from '../components/states'
import { Chips, Facts, Highlights, Scores, Synopsis } from '../components/title/About'
import { FavoriteButton, MoreSheet } from '../components/title/Actions'
import { AnimeParts } from '../components/title/AnimeParts'
import { Platforms } from '../components/title/Platforms'
import { BackButton } from '../components/title/BackButton'
import { StatusPanel } from '../components/title/StatusPanel'
import { TimeToBeat } from '../components/title/TimeToBeat'
import { TitleTabs } from '../components/title/TitleTabs'
import { WatchProviders } from '../components/title/WatchProviders'
import { formatScore } from '../components/title'

const PHONE = '(max-width: 767px)'
const WIDE = '(min-width: 1280px)'

const notFound = (error: Error | null) => error instanceof HttpError && error.status === 404

export function TitlePage() {
  const { media, source, id } = useParams({ from: '/titulo/$media/$source/$id' })
  const identity = { media_type: media, source, media_id: id }
  const data = useTitleData(identity)
  const info = useTitleInfo(identity)
  const { t } = useTranslation()
  const slow = useDelayed(!data.data)

  const missing = notFound(data.error) || (!data.data?.title && notFound(info.error))
  if (missing) return <Problem message={t('title.notFound')} />
  if (data.isError && !data.data) return <Problem message={t('title.failed')} retry={() => data.refetch()} />

  const name = data.data?.title?.title ?? info.data?.title
  if (!data.data || !name) {
    // Fora da biblioteca não há nada para mostrar sem o provedor.
    if (data.data && info.isError) {
      return <Problem message={providerMessage(info.error, t)} retry={() => info.refetch()} />
    }
    return (
      <div role="status" className="px-4 pt-20 md:px-7">
        {slow && <p className="text-quiet">{t('common.loading')}</p>}
      </div>
    )
  }

  return (
    <Page
      // Outro título, outro estado: diálogos e rascunhos recomeçam.
      key={`${media}/${source}/${id}`}
      identity={identity}
      name={name}
      data={data.data}
      info={info.data}
      error={info.isError ? info.error : null}
      retry={() => info.refetch()}
    />
  )
}

function providerMessage(error: Error | null, t: ReturnType<typeof useTranslation>['t']): string {
  const provider = error instanceof HttpError ? error.provider : undefined
  return provider ? t('online.providerFailed', { provider }) : t('title.infoFailed')
}

function Problem({ message, retry }: { message: string; retry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="px-4 pt-20 md:px-7">
      <Notice role="alert" message={message}>
        {retry ? (
          <button type="button" onClick={retry} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
            {t('common.retry')}
          </button>
        ) : (
          <BackButton />
        )}
      </Notice>
    </div>
  )
}

type PageProps = {
  identity: { media_type: string; source: string; media_id: string }
  name: string
  data: TitleData
  info?: TitleInfo
  error: Error | null
  retry: () => void
}

function Page({ identity, name, data, info, error, retry }: PageProps) {
  const { t, i18n } = useTranslation()
  const phone = useMediaQuery(PHONE)
  const wide = useMediaQuery(WIDE)
  const title = data.title
  const media = identity.media_type

  // Sem cores conhecidas, o fundo neutro. A da capa entra diluída, para o texto
  // continuar legível sobre qualquer uma.
  const colors = title?.colors
  const background = colors
    ? `color-mix(in srgb, ${colors.accent} 14%, color-mix(in srgb, ${colors.background} 22%, var(--color-sidebar)))`
    : 'var(--color-panel)'
  const accent = colors ? `color-mix(in srgb, ${colors.accent} 75%, white)` : 'var(--color-ink)'
  const poster = {
    media_type: media as 'movie',
    title: name,
    image: title?.image ?? info?.image ?? null,
    favorite: title?.favorite,
  }
  // Mais claro que a linha: uma cor de capa escura não serviria para texto.
  const lettering = colors ? `color-mix(in srgb, ${colors.accent} 35%, white)` : 'var(--color-soft)'
  const studio = info?.studios[0] ?? info?.developers[0]
  // O nome é o do anime; o desta temporada vai embaixo, quando é outro.
  const heading = data.group?.name ?? name

  const panel = (
    <StatusPanel
      data={data}
      info={info}
      result={{ ...identity, media_type: media as 'movie', title: name }}
      accent={accent}
      compact={phone}
    />
  )

  return (
    <article>
      <div style={{ background, borderBottom: `7px solid ${accent}` }} className="px-4 md:px-7">
        {phone && (
          <div className="flex items-center gap-1 py-2">
            <div className="-ml-2 flex-1">
              <BackButton labelled={false} />
            </div>
            {title && (
              <>
                <FavoriteButton title={title} className="grid size-11 place-items-center rounded-full hover:bg-black/25" />
                <MoreSheet title={title} data={data} info={info} />
              </>
            )}
          </div>
        )}
        <div className="grid grid-cols-[8.25rem_minmax(0,1fr)] items-end gap-x-4 md:grid-cols-[13.75rem_minmax(0,1fr)] md:items-start md:gap-x-7 md:pt-20 xl:grid-cols-[minmax(15rem,21.5rem)_minmax(0,1fr)_19rem] xl:gap-x-9">
          <div className="self-end md:self-start">
            <Poster title={poster} large={!phone} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 pb-3 md:self-stretch md:pb-7">
            <div>
              <h1 className="text-3xl leading-tight font-extrabold break-words [font-stretch:80%] md:text-5xl">{heading}</h1>
              {heading !== name && <p className="mt-1.5 text-lg font-semibold break-words text-soft">{name}</p>}
              {studio && (
                <p className="mt-1.5" style={{ color: lettering }}>
                  {studio}
                </p>
              )}
              {title?.on_steam && (
                <p className="mt-2 w-fit rounded-md bg-black/30 px-2.5 py-1 text-[13px] font-semibold">{title.steam_last_played
                    ? t('title.onSteamPlayed', { day: formatDay(title.steam_last_played, i18n.language) })
                    : t('title.onSteam')}
                </p>
              )}
            </div>
            {!phone && info && <Facts media={media} info={info} />}
            {!phone && !wide && info && <Platforms names={info.platforms} title={title} />}
            {!phone && <Scores source={identity.source} title={title} info={info} />}
            {phone && <PhoneScores info={info} score={title?.score ?? null} average={title?.average?.score ?? null} />}
            {!phone && <About title={title} info={info} data={data} />}
          </div>
          {wide && (
            <div className="flex flex-col gap-3 self-start pb-7">
              {panel}
              {info && <Platforms names={info.platforms} title={title} className="rounded-xl bg-black/30 p-4" />}
            </div>
          )}
        </div>
      </div>
      <AnimeParts group={data.group} moved={data.moved} title={title} current={identity.media_id} />
      <div className="flex flex-col gap-5 px-4 py-5 md:px-7">
        {!wide && <div className="max-w-md">{panel}</div>}
        {phone && info && <Facts media={media} info={info} withYear={false} />}
        {phone && info && <Platforms names={info.platforms} title={title} />}
        {phone && <About title={title} info={info} data={data} />}
        {error ? (
          <Notice role="alert" message={providerMessage(error, t)}>
            <button type="button" onClick={retry} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
              {t('common.retry')}
            </button>
          </Notice>
        ) : (
          !info && (
            <p role="status" className="text-quiet">
              {t('title.loadingInfo')}
            </p>
          )
        )}
        {info?.providers && <WatchProviders providers={info.providers} />}
        {info?.time_to_beat && (
          <TimeToBeat times={info.time_to_beat} played={data.numbers?.watched ?? null} accent={accent} />
        )}
        {info && (
          <TitleTabs
            info={info}
            title={title}
            identity={identity}
            trackTime={data.track_time}
            achievements={data.achievements}
            accent={accent}
            grouped={data.group?.entries.map((entry) => entry.media_id)}
          />
        )}
      </div>
    </article>
  )
}

function About({ title, info, data }: { title: TitleData['title']; info?: TitleInfo; data: TitleData }) {
  return (
    <>
      <Chips title={title} info={info} />
      {info?.synopsis && <Synopsis text={info.synopsis} />}
      {info && <Highlights title={title} info={info} session={data.numbers?.last_session} />}
    </>
  )
}

function PhoneScores({ info, score, average }: { info?: TitleInfo; score: number | null; average: number | null }) {
  const { t, i18n } = useTranslation()
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-bold">
      {info?.release_date && <span className="font-normal text-soft">{info.release_date.slice(0, 4)}</span>}
      {info?.score != null && (
        <span className="flex items-center gap-1">
          <Globe size={15} aria-hidden="true" />
          <span className="sr-only">{info.source_name}: </span>
          {formatScore(info.score, i18n.language)}
        </span>
      )}
      {score !== null && (
        <span className="flex items-center gap-1">
          <Star size={15} aria-hidden="true" fill="currentColor" />
          <span className="sr-only">{t('title.yourScore')}: </span>
          {formatScore(score, i18n.language)}
        </span>
      )}
      {score === null && average !== null && (
        <span className="flex items-center gap-1 font-normal text-soft">
          <Star size={15} aria-hidden="true" />
          <span className="sr-only">{t('average.title')}: </span>
          {formatScore(average, i18n.language)}
        </span>
      )}
    </p>
  )
}
