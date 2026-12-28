// Os serviços em grade (specs 0018 e 0025): um cartão para cada, com o ícone, o
// que traz, como está e o que se faz com ele. Cada um abre um painel; os botões
// no alto deixam só os cartões de alguns tipos de mídia.
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Clapperboard, TvMinimalPlay } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useExtension } from '../../app/extension'
import { formatDay } from '../../app/format'
import { pending, useImports, type Source } from '../../app/imports'
import { useMe } from '../../app/session'
import { useSteam } from '../../app/steam'
import { useBatches, useConnections, working, type Batch } from '../../app/sync'
import { yamtrackUrl } from '../../app/yamtrack'
import letterboxdIcon from '../../assets/letterboxd.png'
import { Chip } from '../ui/chip'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { Badge, type Tone } from './Badge'
import { CardSync } from './CardSync'
import { Connections } from './Connections'
import { ImportPanel } from './ImportPanel'
import { LetterboxdExport, LetterboxdImport } from './LetterboxdPanel'
import type { Panel, PanelTab } from './panels'
import { PanelTabs } from './PanelTabs'
import { MEDIA, PANEL_MEDIA, SERVICES, sourceName, type Media } from './services'
import { PRIMARY, SECONDARY } from './shared'
import { SteamPanel } from './SteamPanel'
import { UploadCard } from './UploadCard'
import { YamtrackExport } from './YamtrackExport'

const IMPORTS: Source[] = ['trakt', 'simkl', 'myanimelist', 'anilist', 'kitsu', 'hltb', 'imdb', 'goodreads', 'yamtrack']
const PANEL_ORDER: Panel[] = ['netflix', 'crunchyroll', 'letterboxd', 'steam', ...IMPORTS]

const ICON = 'size-10 flex-none rounded-lg object-contain'

const icon = (path: string) => <img src={yamtrackUrl(`/static/${path}`)} alt="" className={ICON} />

/** Como está um serviço, no selo do cartão. */
type State = { tone: Tone; text: string }

/** Um botão do cartão: o que se faz e em que aba o painel abre. */
type Action = { id: 'manage' | 'import' | 'export'; tab?: PanelTab }

type CardProps = {
  id: Panel
  name: string
  picture: ReactNode
  brings: string
  state?: State
  actions: Action[]
  about: string
  /** Um formulário curto não pede o painel largo. */
  narrow?: boolean
  open: Panel | undefined
  /** O que o cartão faz sem abrir o painel. */
  extra?: ReactNode
  children: ReactNode
}

/** Abre e fecha um painel pelo endereço. */
function usePanel() {
  const navigate = useNavigate()
  return (id: Panel | undefined, tab?: PanelTab) =>
    void navigate({ to: '/sincronizacao', search: id ? { service: id, tab } : {}, replace: !id })
}

/** O cartão e o painel que ele abre; qual está aberto fica no endereço. */
function Card({ id, name, picture, brings, state, actions, about, narrow, open, extra, children }: CardProps) {
  const { t } = useTranslation()
  const show = usePanel()
  // O foco volta para o botão que abriu.
  const opener = useRef<HTMLButtonElement>(null)

  return (
    <li aria-label={name} className="flex flex-col gap-3 rounded-lg bg-panel p-4">
      <div className="flex items-center gap-3">
        {picture}
        <div className="min-w-0">
          <h3 className="font-bold break-words">{name}</h3>
          <p className="text-sm text-quiet">{brings}</p>
        </div>
      </div>
      {state && <Badge tone={state.tone}>{state.text}</Badge>}
      {extra}
      <div className="mt-auto flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            aria-haspopup="dialog"
            aria-label={t(`sync.grid.of.${action.id}`, { name })}
            className={action.id === 'export' ? SECONDARY : PRIMARY}
            onClick={(event) => {
              opener.current = event.currentTarget
              show(id, action.tab)
            }}
          >
            {t(`sync.grid.${action.id}`)}
          </button>
        ))}
      </div>
      <DialogRoot open={open === id} onOpenChange={(next) => show(next ? id : undefined)}>
        <DialogPanel
          title={name}
          description={about}
          closeLabel={t('common.close')}
          wide={!narrow}
          onCloseAutoFocus={(event) => {
            if (!opener.current) return
            event.preventDefault()
            opener.current.focus()
          }}
        >
          {children}
        </DialogPanel>
      </DialogRoot>
    </li>
  )
}

/** A aba de um painel de importar e exportar, que o endereço diz. */
function TwoWays({ id, imports, exports }: { id: Panel; imports: ReactNode; exports: ReactNode }) {
  const { t } = useTranslation()
  // O nome `tab` também é das abas de um título, com outros valores.
  const tab: PanelTab = useSearch({ strict: false }).tab === 'export' ? 'export' : 'import'
  const navigate = useNavigate()

  return (
    <PanelTabs
      label={t('sync.tabs.ways')}
      tabs={[
        { id: 'import', label: t('sync.tabs.import') },
        { id: 'export', label: t('sync.tabs.export') },
      ]}
      value={tab}
      onChange={(next) =>
        void navigate({ to: '/sincronizacao', search: { service: id, tab: next }, replace: true })
      }
    >
      {tab === 'export' ? exports : imports}
    </PanelTabs>
  )
}

/** O que as importações de um serviço de streaming dizem dele. */
function useBatchState(service: string, batches: Batch[]) {
  const { t, i18n } = useTranslation()
  const mine = batches.filter((batch) => batch.service === service)
  const done = mine.find((batch) => batch.stage === 'done')
  return {
    waiting: mine.some((batch) => batch.stage === 'preview')
      ? { tone: 'warn' as const, text: t('sync.badge.check') }
      : mine.some(working)
        ? { tone: 'run' as const, text: t('sync.badge.importing') }
        : undefined,
    last: done && { tone: 'ok' as const, text: t('sync.badge.imported', { day: formatDay(done.created_at, i18n.language) }) },
  }
}

// O desenho é nosso: as marcas dos serviços não podem ser usadas sem permissão.
const STREAMING = {
  netflix: { name: 'Netflix', Icon: Clapperboard, brings: 'films' },
  crunchyroll: { name: 'Crunchyroll', Icon: TvMinimalPlay, brings: 'anime' },
} as const

type Extension = ReturnType<typeof useExtension>
type Opening = { open: Panel | undefined }

/** Um serviço lido pela extensão; o da Netflix aceita também o arquivo. */
function Streaming({ id, open, extension, batches }: Opening & { id: keyof typeof STREAMING; extension: Extension; batches: Batch[] }) {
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
  const { waiting, last } = useBatchState(id, batches)
  const state: State = trouble
    ? { tone: 'warn', text: t('sync.badge.attention') }
    : (waiting ??
      (count ? { tone: 'ok', text: t('sync.badge.browsers', { count }) } : (last ?? { tone: 'off', text: t('sync.badge.unused') })))
  const connections = <Connections extension={extension} service={id} />

  return (
    <Card
      id={id}
      open={open}
      name={name}
      picture={
        <span className={`${ICON} grid place-items-center bg-control`}>
          <Icon size={22} aria-hidden="true" />
        </span>
      }
      brings={t(`sync.grid.brings.${brings}`)}
      state={state}
      actions={[{ id: 'manage' }]}
      extra={<CardSync id={id} name={name} extension={extension} batches={batches} said={said} />}
      about={t(`sync.grid.about.${id}`)}
    >
      {id === 'netflix' ? <Netflix connections={connections} /> : connections}
    </Card>
  )
}

function Netflix({ connections }: { connections: ReactNode }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'extension' | 'file'>('extension')

  return (
    <PanelTabs
      label={t('sync.tabs.how')}
      tabs={[
        { id: 'extension', label: t('sync.tabs.extension') },
        { id: 'file', label: t('sync.tabs.file') },
      ]}
      value={tab}
      onChange={setTab}
    >
      {tab === 'file' ? <UploadCard /> : connections}
    </PanelTabs>
  )
}

// O ícone oficial, sem alterações, como as regras da marca pedem (NOTICE.md).
function Letterboxd({ open, batches }: Opening & { batches: Batch[] }) {
  const { t } = useTranslation()
  const { waiting, last } = useBatchState('letterboxd', batches)

  return (
    <Card
      id="letterboxd"
      open={open}
      name="Letterboxd"
      picture={<img src={letterboxdIcon} alt="" className={ICON} />}
      brings={t('sync.grid.brings.movies')}
      state={waiting ?? last ?? { tone: 'off', text: t('sync.badge.unused') }}
      actions={[
        { id: 'import', tab: 'import' },
        { id: 'export', tab: 'export' },
      ]}
      about={t('sync.grid.about.letterboxd')}
    >
      <TwoWays id="letterboxd" imports={<LetterboxdImport />} exports={<LetterboxdExport />} />
    </Card>
  )
}

function Steam({ open }: Opening) {
  const { t, i18n } = useTranslation()
  const steam = useSteam()
  const account = steam.data?.account
  const state: State | undefined = !steam.data
    ? undefined
    : !account
      ? { tone: 'off', text: t('sync.badge.notConnected') }
      : account.problem || steam.data.scheduled_import
        ? { tone: 'warn', text: t('sync.badge.attention') }
        : account.working
          ? { tone: 'run', text: t('sync.badge.updating') }
          : {
              tone: 'ok',
              text: account.updated_at
                ? t('sync.badge.updated', { day: formatDay(account.updated_at, i18n.language) })
                : t('sync.badge.connected'),
            }

  return (
    <Card
      id="steam"
      open={open}
      name="Steam"
      picture={icon('img/steam-logo.ico')}
      brings={t('sync.grid.brings.games')}
      state={state}
      actions={[{ id: 'manage' }]}
      about={t('sync.grid.steamAbout')}
    >
      <SteamPanel />
    </Card>
  )
}

/** O cartão de uma importação do Yamtrack: o que roda, o que falhou, o que está agendado. */
function Imported({ id, open }: Opening & { id: Source }) {
  const { t, i18n } = useTranslation()
  const show = usePanel()
  const imports = useImports().data
  const service = SERVICES[id]
  const name = sourceName(t, id)
  // A lista vem da mais nova para a mais velha.
  const results = imports?.results.filter((one) => one.source === id) ?? []
  const schedule = imports?.schedules.find((one) => one.source === id)
  const latest = results[0]
  const state: State = results.some(pending)
    ? { tone: 'run', text: t('sync.badge.importing') }
    : latest?.state === 'failed'
      ? { tone: 'bad', text: t('sync.badge.failed') }
      : latest?.warnings
        ? { tone: 'warn', text: t('sync.badge.warnings') }
        : schedule
          ? {
              tone: 'clock',
              // A hora já vem no fuso da instância.
              text: t(`sync.badge.scheduled.${schedule.frequency}`, { time: schedule.next_run.slice(11, 16) }),
            }
          : latest
            ? { tone: 'ok', text: t('sync.badge.imported', { day: formatDay(latest.date, i18n.language) }) }
            : { tone: 'off', text: t('sync.badge.unused') }
  const csv = id === 'yamtrack'
  const form = <ImportPanel service={id} onDone={() => show(undefined)} />

  return (
    <Card
      id={id}
      open={open}
      name={name}
      picture={icon(service.icon)}
      brings={t(`sync.grid.brings.${service.brings}`)}
      state={state}
      actions={
        csv
          ? [
              { id: 'import', tab: 'import' },
              { id: 'export', tab: 'export' },
            ]
          : [{ id: 'import' }]
      }
      about={csv ? t('sync.grid.csvAbout') : t('sync.grid.importAbout', { name })}
      narrow
    >
      {csv ? <TwoWays id={id} imports={form} exports={<YamtrackExport />} /> : form}
    </Card>
  )
}

/** Os botões de mídia: nenhum ligado mostra todos os cartões. */
function Filter({ chosen, onChange }: { chosen: Media[]; onChange: (chosen: Media[]) => void }) {
  const { t } = useTranslation()
  const me = useMe()
  // O tipo desligado nas preferências não tem botão.
  const offered = MEDIA.filter((media) => me.media_types.includes(media))

  return (
    <div role="group" aria-label={t('sync.grid.filter')} className="flex flex-wrap gap-2">
      <Chip on={!chosen.length} onClick={() => onChange([])}>
        {t('media.allShort')}
      </Chip>
      {offered.map((media) => (
        <Chip
          key={media}
          on={chosen.includes(media)}
          onClick={() =>
            onChange(chosen.includes(media) ? chosen.filter((one) => one !== media) : [...chosen, media])
          }
        >
          {t(`media.${media}`)}
        </Chip>
      ))}
    </div>
  )
}

export function ServiceGrid({ open }: Opening) {
  const { t } = useTranslation()
  // Ouve a extensão com os painéis fechados também: o que ela enviar aparece.
  const extension = useExtension()
  const batches = useBatches().data?.results ?? []
  const [chosen, setChosen] = useState<Media[]>([])
  const shown = PANEL_ORDER.filter(
    (id) => !chosen.length || PANEL_MEDIA[id].some((media) => chosen.includes(media)),
  )

  const card = (id: Panel) => {
    switch (id) {
      case 'netflix':
      case 'crunchyroll':
        return <Streaming key={id} id={id} open={open} extension={extension} batches={batches} />
      case 'letterboxd':
        return <Letterboxd key={id} open={open} batches={batches} />
      case 'steam':
        return <Steam key={id} open={open} />
      default:
        return <Imported key={id} id={id} open={open} />
    }
  }

  return (
    <section aria-labelledby="sync-services" className="flex flex-col gap-3">
      <h2 id="sync-services" className="sr-only">
        {t('sync.grid.title')}
      </h2>
      <Filter chosen={chosen} onChange={setChosen} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shown.map(card)}</ul>
    </section>
  )
}
