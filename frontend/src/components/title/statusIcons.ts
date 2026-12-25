import { Bookmark, Check, CircleSlash, Gift, Package, Pause, Play, type LucideIcon } from 'lucide-react'
import type { Status } from '../../routes/library-search'

export const STATUS_ICONS: Record<Status, LucideIcon> = {
  'In progress': Play,
  Planning: Bookmark,
  Owned: Package,
  Wanted: Gift,
  Completed: Check,
  Paused: Pause,
  Dropped: CircleSlash,
}
