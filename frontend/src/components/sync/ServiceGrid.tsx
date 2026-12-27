// Os serviços em grade (spec 0018): um cartão para cada, com o ícone, o que traz
// e como está. Cada um abre um painel.
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Clapperboard, TvMinimalPlay } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useExtension } from '../../app/extension'
import { pending, useImports, type Source } from '../../app/imports'
import { useSteam } from '../../app/steam'
import { useConnections } from '../../app/sync'
import { yamtrackUrl } from '../../app/yamtrack'
import letterboxdIcon from '../../assets/letterboxd.png'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { Connections } from './Connections'
import { ImportPanel } from './ImportPanel'
import { LetterboxdPanel } from './LetterboxdPanel'
import type { Panel } from './panels'
import { SERVICES, sourceName } from './services'
import { SECONDARY } from './shared'
import { SteamPanel } from './SteamPanel'
import { UploadCard } from './UploadCard'

const IMPORTS: Source[] = ['trakt', 'simkl', 'myanimelist', 'anilist', 'kitsu', 'hltb', 'imdb', 'goodreads', 'yamtrack']

const ICON = 'size-10 flex-none rounded-lg object-contain'
const ACTION = `${SECONDARY} flex items-center gap-2 self-start`

const icon = (path: string) => <img src={yamtrackUrl(`/static/${path}`)} alt="" className={ICON} />

type CardProps = {
  name: string
  picture: ReactNode
  brings: string
  state?: string
  /** O que pede que se faça algo: em destaque. */
  attention?: boolean
  children: ReactNode
}

function Card({ name, picture, brings, state, attention, children }: CardProps) {
  return (
    <li aria-label={name} className="flex flex-col gap-3 rounded-lg bg-panel p-4">
      <div className="flex items-center gap-3">
        {picture}
        <div className="min-w-0">
          <h3 className="font-bold break-words">{name}</h3>
          <p className="text-sm text-quiet">{brings}</p>
        </div>
      </div>
      {state && <p className={`text-sm ${attention ? 'font-semibold' : 'text-soft'}`}>{state}</p>}
      <div className="mt-auto flex flex-col">{children}</div>
    </li>
  )
}

type Opening = { open: Panel | undefined }

/** Abre e fecha um painel pelo endereço. */
function usePanel() {
  const navigate = useNavigate()
  return (id: Panel | undefined) =>
    void navigate({ to: '/sincronizacao', search: id ? { service: id } : {}, replace: !id })
}

type PanelProps = Omit<CardProps, 'children'> &
  Opening & {
    id: Panel
    about: string
    /** Um formulário curto não pede o painel largo. */
    narrow?: boolean
    children: ReactNode
  }

/** O cartão que abre um painel; qual está aberto fica no endereço. */
function Opens({ id, open, about, narrow, children, ...card }: PanelProps) {
  const { t } = useTranslation()
  const show = usePanel()

  return (
    <DialogRoot open={open === id} onOpenChange={(next) => show(next ? id : undefined)}>
      <Card {...card}>
        <DialogTrigger asChild>
          <button type="button" aria-label={t('sync.grid.openOf', { name: card.name })} className={ACTION}>
            {t('sync.grid.open')}
          </button>
        </DialogTrigger>
      </Card>
      <DialogPanel title={card.name} description={about} closeLabel={t('common.close')} wide={!narrow}>
        {children}
      </DialogPanel>
    </DialogRoot>
  )
}

// O desenho é nosso: as marcas dos serviços não podem ser usadas sem permissão.
const STREAMING = {
  netflix: { name: 'Netflix', Icon: Clapperboard, brings: 'films' },
  crunchyroll: { name: 'Crunchyroll', Icon: TvMinimalPlay, brings: 'anime' },
} as const

type Extension = ReturnType<typeof useExtension>

/** Um serviço lido pela extensão; o da Netflix aceita também o arquivo. */
function Streaming({ id, open, extension }: Opening & { id: keyof typeof STREAMING; extension: Extension }) {
  const { t } = useTranslation()
  const links = useConnections()
  const { name, Icon, brings } = STREAMING[id]
  const said = links.data?.flatMap((link) => link.services.filter((one) => one.service === id)) ?? []
  const trouble =
    !!extension.state?.services.some((one) => one.id === id && one.on && one.state === 'needs_login') ||
    said.some((one) => one.state !== 'ok')
  // Todo navegador conectado serve ao arquivo e à Netflix; do Crunchyroll, os que o ligaram.
  const count =
    links.data?.filter((link) => id === 'netflix' || link.services.some((one) => one.service === id)).length ?? 0

  return (
    <Opens
      id={id}
      open={open}
      name={name}
      picture={
        <span className={`${ICON} grid place-items-center bg-control`}>
          <Icon size={22} aria-hidden="true" />
        </span>
      }
      brings={t(`sync.grid.brings.${brings}`)}
      state={
        trouble
          ? t('sync.grid.attention')
          : count
            ? t('sync.grid.browsers', { count })
            : t(`sync.grid.idle.${id}`)
      }
      attention={trouble}
      about={t(`sync.grid.about.${id}`)}
    >
      {id === 'netflix' && <UploadCard />}
      <Connections extension={extension} service={id} />
    </Opens>
  )
}

// O ícone oficial, sem alterações, como as regras da marca pedem (NOTICE.md).
function Letterboxd({ open }: Opening) {
  const { t } = useTranslation()

  return (
    <Opens
      id="letterboxd"
      open={open}
      name="Letterboxd"
      picture={<img src={letterboxdIcon} alt="" className={ICON} />}
      brings={t('sync.grid.brings.movies')}
      state={t('sync.grid.idle.letterboxd')}
      about={t('sync.grid.about.letterboxd')}
    >
      <LetterboxdPanel />
    </Opens>
  )
}

function Steam({ open }: Opening) {
  const { t } = useTranslation()
  const steam = useSteam()
  const account = steam.data?.account
  const trouble = !!account && (!!account.problem || !!steam.data?.scheduled_import)

  return (
    <Opens
      id="steam"
      open={open}
      name="Steam"
      picture={icon('img/steam-logo.ico')}
      brings={t('sync.grid.brings.games')}
      state={
        !steam.data
          ? undefined
          : !account
            ? t('sync.grid.notConnected')
            : trouble
              ? t('sync.grid.attention')
              : account.working
                ? t('sync.steam.updating')
                : t('sync.steam.as', { name: account.profile_name })
      }
      attention={trouble}
      about={t('sync.grid.steamAbout')}
    >
      <SteamPanel />
    </Opens>
  )
}

/** O cartão de uma importação do Yamtrack: o que roda, o que falhou, o que está agendado. */
function Imported({ id, open }: Opening & { id: Source }) {
  const { t } = useTranslation()
  const show = usePanel()
  const imports = useImports().data
  const service = SERVICES[id]
  const name = sourceName(t, id)
  // A lista vem da mais nova para a mais velha.
  const results = imports?.results.filter((one) => one.source === id) ?? []
  const schedule = imports?.schedules.find((one) => one.source === id)
  const running = results.some(pending)
  const failed = !running && results[0]?.state === 'failed'

  return (
    <Opens
      id={id}
      open={open}
      name={name}
      picture={icon(service.icon)}
      brings={t(`sync.grid.brings.${service.brings}`)}
      state={
        running
          ? t('sync.grid.importing')
          : failed
            ? t('sync.grid.failed')
            : schedule
              ? t(`sync.grid.scheduled.${schedule.frequency}`)
              : undefined
      }
      attention={failed}
      about={id === 'yamtrack' ? t('sync.grid.csvAbout') : t('sync.grid.importAbout', { name })}
      narrow
    >
      <ImportPanel service={id} onDone={() => show(undefined)} />
    </Opens>
  )
}

export function ServiceGrid({ open }: Opening) {
  const { t } = useTranslation()
  // Ouve a extensão com os painéis fechados também: o que ela enviar aparece.
  const extension = useExtension()

  return (
    <section aria-labelledby="sync-services" className="flex flex-col gap-2">
      <h2 id="sync-services" className="sr-only">
        {t('sync.grid.title')}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Streaming id="netflix" open={open} extension={extension} />
        <Streaming id="crunchyroll" open={open} extension={extension} />
        <Letterboxd open={open} />
        <Steam open={open} />
        {IMPORTS.map((id) => (
          <Imported key={id} id={id} open={open} />
        ))}
      </ul>
    </section>
  )
}
