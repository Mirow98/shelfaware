// Os serviços em grade (spec 0018): um cartão para cada, com o ícone, o que traz
// e como está. A Netflix e a Steam abrem um painel; os outros, por enquanto, a
// tela de importação do Yamtrack.
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Clapperboard, ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useExtension } from '../../app/extension'
import { useSteam } from '../../app/steam'
import { useConnections } from '../../app/sync'
import { yamtrackUrl } from '../../app/yamtrack'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { Connections } from './Connections'
import type { Panel } from './panels'
import { SECONDARY } from './shared'
import { SteamPanel } from './SteamPanel'
import { UploadCard } from './UploadCard'

type Brings = 'films' | 'filmsAnime' | 'animeManga' | 'games' | 'books' | 'everything'

// Os ícones são os que o Yamtrack já serve.
const ELSEWHERE: { name: string; icon: string; brings: Brings }[] = [
  { name: 'Trakt', icon: 'img/trakt-logo.svg', brings: 'films' },
  { name: 'SIMKL', icon: 'img/simkl-logo.png', brings: 'filmsAnime' },
  { name: 'MyAnimeList', icon: 'img/mal-logo.ico', brings: 'animeManga' },
  { name: 'AniList', icon: 'img/anilist-logo.svg', brings: 'animeManga' },
  { name: 'Kitsu', icon: 'img/kitsu-logo.png', brings: 'animeManga' },
  { name: 'HowLongToBeat', icon: 'img/hltb-logo.png', brings: 'games' },
  { name: 'IMDb', icon: 'img/imdb-logo.png', brings: 'films' },
  { name: 'Goodreads', icon: 'img/logo-goodreads.svg', brings: 'books' },
  // Sem nome: o do arquivo é traduzido.
  { name: '', icon: 'favicon/android-chrome-192x192.png', brings: 'everything' },
]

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

/** O cartão que abre um painel; qual está aberto fica no endereço. */
function Opens({ id, open, about, children, ...card }: Omit<CardProps, 'children'> & Opening & { id: Panel; about: string; children: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <DialogRoot
      open={open === id}
      onOpenChange={(next) =>
        void navigate({ to: '/sincronizacao', search: next ? { service: id } : {}, replace: !next })
      }
    >
      <Card {...card}>
        <DialogTrigger asChild>
          <button type="button" aria-label={t('sync.grid.openOf', { name: card.name })} className={ACTION}>
            {t('sync.grid.open')}
          </button>
        </DialogTrigger>
      </Card>
      <DialogPanel title={card.name} description={about} closeLabel={t('common.close')} wide>
        {children}
      </DialogPanel>
    </DialogRoot>
  )
}

function Netflix({ open }: Opening) {
  const { t } = useTranslation()
  const links = useConnections()
  // Ouve a extensão com o painel fechado também: o que ela enviar aparece.
  const extension = useExtension()
  const trouble =
    !!extension.state?.services.some((one) => one.on && one.state === 'needs_login') ||
    !!links.data?.some((link) => link.services.some((one) => one.state !== 'ok'))
  const count = links.data?.length ?? 0

  return (
    <Opens
      id="netflix"
      open={open}
      name="Netflix"
      picture={
        <span className={`${ICON} grid place-items-center bg-control`}>
          <Clapperboard size={22} aria-hidden="true" />
        </span>
      }
      brings={t('sync.grid.brings.films')}
      state={
        trouble
          ? t('sync.grid.attention')
          : count
            ? t('sync.grid.browsers', { count })
            : t('sync.grid.netflixIdle')
      }
      attention={trouble}
      about={t('sync.grid.netflixAbout')}
    >
      <UploadCard />
      <Connections extension={extension} />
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

export function ServiceGrid({ open }: Opening) {
  const { t } = useTranslation()

  return (
    <section aria-labelledby="sync-services" className="flex flex-col gap-2">
      <h2 id="sync-services" className="sr-only">
        {t('sync.grid.title')}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Netflix open={open} />
        <Steam open={open} />
        {ELSEWHERE.map((one) => {
          const name = one.name || t('sync.grid.csv')
          return (
            <Card key={one.icon} name={name} picture={icon(one.icon)} brings={t(`sync.grid.brings.${one.brings}`)}>
              <a
                href={yamtrackUrl('/settings/import')}
                aria-label={t('sync.grid.importOf', { name })}
                className={ACTION}
              >
                {t('sync.grid.import')}
                <ExternalLink size={16} aria-hidden="true" />
              </a>
            </Card>
          )
        })}
      </ul>
      <p className="text-sm text-quiet">{t('sync.grid.elsewhere')}</p>
    </section>
  )
}
