import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { Ellipsis } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../components/ui/menu'
import { PendingCount } from './PendingCount'
import { BOTTOM_BAR, BOTTOM_MORE, SYNC } from './sections'
import { useSyncPending } from './syncPending'

const ITEM = 'flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold'

export function BottomBar() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const inMore = BOTTOM_MORE.some((section) => pathname.endsWith(section.path))
  const pending = useSyncPending()

  return (
    <nav
      aria-label={t('nav.main')}
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-board bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {BOTTOM_BAR.map(({ id, path, label, icon: Icon }) => (
        <Link
          key={id}
          to={path}
          activeOptions={{ exact: path === '/' }}
          className={ITEM}
          activeProps={{ className: 'text-white' }}
          inactiveProps={{ className: 'text-quiet' }}
        >
          <Icon size={22} aria-hidden="true" />
          {t(label)}
        </Link>
      ))}
      <MenuRoot>
        <MenuTrigger className={`relative ${ITEM} ${inMore ? 'text-white' : 'text-quiet'}`}>
          <Ellipsis size={22} aria-hidden="true" />
          {t('nav.more')}
          <PendingCount count={pending} className="absolute top-1 left-1/2 ml-2 h-5 min-w-5" />
        </MenuTrigger>
        <MenuContent side="top">
          {BOTTOM_MORE.map(({ id, path, label, icon: Icon }) => (
            <MenuItem key={id} onSelect={() => navigate({ to: path })}>
              <Icon size={18} aria-hidden="true" />
              {t(label)}
              {id === SYNC.id && <PendingCount count={pending} className="ml-auto" />}
            </MenuItem>
          ))}
        </MenuContent>
      </MenuRoot>
    </nav>
  )
}
