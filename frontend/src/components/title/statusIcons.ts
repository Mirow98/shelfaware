import { Bookmark, Check, CircleSlash, Pause, Play, type LucideIcon } from 'lucide-react'
import type { Status } from '../../routes/library-search'

export const STATUS_ICONS: Record<Status, LucideIcon> = {
  'In progress': Play,
  Planning: Bookmark,
  Completed: Check,
  Paused: Pause,
  Dropped: CircleSlash,
}
