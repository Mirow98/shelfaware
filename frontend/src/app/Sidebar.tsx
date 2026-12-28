import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PendingCount } from './PendingCount'
import { SIDEBAR_GROUPS, SYNC } from './sections'
import { readStored, writeStored } from './storage'
import { useSyncPending } from './syncPending'

export function Sidebar() {
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState(() => readStored('sidebar') === 'collapsed')
  const pending = useSyncPending()
  const toggle = () => {
    writeStored('sidebar', collapsed ? 'open' : 'collapsed')
    setCollapsed(!collapsed)
  }
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <nav
      aria-label={t('nav.main')}
      data-collapsed={collapsed}
      className={`sticky top-0 hidden h-dvh flex-none flex-col gap-1 overflow-x-hidden overflow-y-auto bg-sidebar px-3 py-4 transition-[width] duration-300 md:flex ${collapsed ? 'w-18' : 'w-58'}`}
    >
      <div className="mb-3 flex h-11 flex-none items-center gap-1.5">
        <button
          onClick={toggle}
          aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          aria-expanded={!collapsed}
          className="grid size-11 flex-none place-items-center rounded-lg hover:bg-control"
        >
          <Toggle size={20} aria-hidden="true" />
        </button>
        {!collapsed && <span className="text-[19px] font-extrabold [font-stretch:112%]">Shelfaware</span>}
      </div>
      {SIDEBAR_GROUPS.map((group, index) => (
        <div key={index} className="flex flex-col gap-1">
          {index > 0 && <hr className="mx-3 my-3 border-board" />}
          {group.map(({ id, path, label, icon: Icon }) => (
            <Link
              key={id}
              to={path}
              title={t(label)}
              activeOptions={{ exact: path === '/' }}
              className="relative flex h-11 flex-none items-center gap-3.5 rounded-lg px-3.5 text-[15px] font-medium whitespace-nowrap"
              activeProps={{ className: 'bg-control text-white' }}
              inactiveProps={{ className: 'text-soft hover:bg-control' }}
            >
              <Icon size={20} aria-hidden="true" className="flex-none" />
              <span className={collapsed ? 'sr-only' : ''}>{t(label)}</span>
              {id === SYNC.id && (
                // Recolhido, o número fica no canto do ícone.
                <PendingCount count={pending} className={collapsed ? 'absolute top-0 right-0 h-5 min-w-5' : 'ml-auto'} />
              )}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )
}
