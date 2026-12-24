import type { ReactNode } from 'react'
import { BottomBar } from './BottomBar'
import { MediaProvider } from './media'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { useDragScroll } from './useDragScroll'

export function Shell({ children }: { children: ReactNode }) {
  useDragScroll()
  return (
    <MediaProvider>
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className="relative min-w-0 flex-1 pb-24 md:pb-16">
          <TopBar />
          <main>{children}</main>
        </div>
        <BottomBar />
      </div>
    </MediaProvider>
  )
}
