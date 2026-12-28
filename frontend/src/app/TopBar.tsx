import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  ArrowDownUp,
  Bell,
  ChevronDown,
  LayoutGrid,
  Link2,
  LogOut,
  Music,
  Search,
  Settings,
  SlidersHorizontal,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { logout } from '../api/auth'
import { MediaIcon } from '../components/icons'
import { BackButton } from '../components/title/BackButton'
import {
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from '../components/ui/menu'
import { changeLanguage, LANGUAGES } from '../i18n'
import { MUSIC, useMedia } from './media'
import { useShowMusic } from './music'
import { ALL_SECTIONS, HOME, LIBRARY, LISTS, SEARCH } from './sections'
import { endSession, useMe } from './session'
import { yamtrackUrl } from './yamtrack'

const SETTINGS = [
  { path: '/settings/preferences', label: 'profile.preferences', icon: Settings },
  { path: '/settings/notifications', label: 'profile.notifications', icon: Bell },
  { path: '/settings/integrations', label: 'profile.integrations', icon: Link2 },
  { path: '/settings/import', label: 'profile.importExport', icon: ArrowDownUp },
] as const

const PILL = 'flex h-11 items-center gap-2 rounded-full bg-control text-[15px] font-semibold'

function MediaSelector() {
  const { t } = useTranslation()
  const { media: elsewhere, chosen, setMedia } = useMedia()
  const me = useMe()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // "Músicas" só vale nas telas que a conhecem: nas outras, o que se vê é tudo.
  const media = /\/(biblioteca|musica)/.test(pathname) ? chosen : elsewhere
  const choose = (next: string) => {
    setMedia(next)
    if (next === MUSIC && !pathname.endsWith(LIBRARY.path)) void navigate({ to: '/biblioteca' })
  }
  const icon = media === 'all' ? <LayoutGrid size={18} aria-hidden="true" /> : <MediaIcon type={media} size={18} />
  const name = t(media === 'all' ? 'media.all' : `media.${media as 'movie'}`)

  return (
    <MenuRoot>
      <MenuTrigger className={`${PILL} px-3 md:px-4`} aria-label={`${t('media.select')}: ${name}`}>
        {icon}
        {/* Com o menu lateral aberto, o nome por extenso só cabe em telas largas. */}
        <span className="hidden lg:inline">{name}</span>
        <span className="lg:hidden">{media === 'all' ? t('media.allShort') : name}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </MenuTrigger>
      <MenuContent>
        <MenuRadioGroup value={media} onValueChange={choose}>
          <MenuRadioItem value="all">
            <LayoutGrid size={18} aria-hidden="true" />
            {t('media.all')}
          </MenuRadioItem>
          {[...me.media_types, ...(me.music ? [MUSIC] : [])].map((type) => (
            <MenuRadioItem key={type} value={type}>
              <MediaIcon type={type} size={18} />
              {t(`media.${type as 'movie'}`)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </MenuRoot>
  )
}

function ProfileMenu() {
  const { t, i18n } = useTranslation()
  const me = useMe()
  const client = useQueryClient()
  const navigate = useNavigate()
  const showMusic = useShowMusic()
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      endSession(client)
      await navigate({ to: '/' })
    },
  })

  return (
    <MenuRoot>
      <MenuTrigger className={`${PILL} pr-3 pl-1`} aria-label={t('profile.menu')}>
        <span className="grid size-9 place-items-center rounded-full bg-ink text-base font-bold text-sidebar uppercase">
          {me.username.slice(0, 1)}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </MenuTrigger>
      <MenuContent>
        {SETTINGS.map(({ path, label, icon: Icon }) => (
          <MenuItem key={path} asChild>
            <a href={yamtrackUrl(path)}>
              <Icon size={18} aria-hidden="true" />
              {t(label)}
            </a>
          </MenuItem>
        ))}
        <MenuItem onSelect={() => showMusic.mutate(!me.music)}>
          <Music size={18} aria-hidden="true" />
          {t(me.music ? 'music.hide' : 'music.show')}
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>{t('profile.language')}</MenuLabel>
        <MenuRadioGroup value={i18n.language} onValueChange={changeLanguage}>
          {LANGUAGES.map((language) => (
            <MenuRadioItem key={language.code} value={language.code}>
              {language.name}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem onSelect={() => signOut.mutate()}>
          <LogOut size={18} aria-hidden="true" />
          {t('profile.signOut')}
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  )
}

export function TopBar() {
  const { t } = useTranslation()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // Uma lista aberta continua em "Listas".
  const section = /\/listas\//.test(pathname)
    ? LISTS
    : (ALL_SECTIONS.find((item) => item.path !== '/' && pathname.endsWith(item.path)) ?? HOME)

  // Na página de um título a barra fica por cima do fundo colorido, sem rolar
  // junto; no celular a própria página desenha a dela.
  const onTitle = /\/(titulo|musica)\//.test(pathname)

  return (
    <header
      className={
        onTitle
          ? 'absolute inset-x-0 top-0 z-20 hidden min-h-17 items-center gap-2.5 px-7 py-3 md:flex'
          : 'sticky top-0 z-20 flex min-h-17 items-center gap-1.5 bg-bg px-3 py-3 md:gap-2.5 md:px-7'
      }
    >
      {onTitle ? (
        <div className="flex min-w-0 flex-1">
          <BackButton />
        </div>
      ) : (
        <h1 className="min-w-0 flex-1 truncate text-xl leading-8 font-bold min-[400px]:text-[26px] [font-stretch:108%]">
          {t(section.label)}
        </h1>
      )}
      {section === HOME && !onTitle && (
        <Link
          to="/"
          search={{ customize: true }}
          aria-label={t('home.customize')}
          className="flex h-11 min-w-11 flex-none items-center justify-center gap-2 rounded-full text-[15px] font-semibold hover:bg-control md:px-4"
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          <span className="max-md:hidden">{t('home.customizeShort')}</span>
        </Link>
      )}
      <Link
        to={SEARCH.path}
        aria-label={t('nav.search')}
        className="hidden size-11 place-items-center rounded-full hover:bg-control md:grid"
      >
        <Search size={20} aria-hidden="true" />
      </Link>
      <MediaSelector />
      <ProfileMenu />
    </header>
  )
}
