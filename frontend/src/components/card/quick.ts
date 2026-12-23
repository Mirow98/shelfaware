import { BookOpen, Check, Clock, Plus, type LucideIcon } from 'lucide-react'
import type { QuickAction } from '../../app/record'

export const QUICK_ICONS: Record<QuickAction, LucideIcon> = {
  watch: Check,
  episode: Plus,
  chapter: Plus,
  issue: Plus,
  play: Plus,
  hours: Clock,
  pages: BookOpen,
}

/** Estas perguntam quanto antes de gravar. */
export const asksAmount = (kind: QuickAction) => kind === 'hours' || kind === 'pages'
