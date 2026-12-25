import { BarChart3, Bookmark, Calendar, Gift, Heart, History, List, Package, Play, Sparkles, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Section } from '../../app/home'

const ICONS = { month: BarChart3, continue: Play, releases: Calendar, discover: Sparkles, planned: Bookmark, owned: Package, wanted: Gift, recent: History, favorites: Heart, list: List }

export type Kind = keyof typeof ICONS

/** "list:3" é uma lista; o resto é o próprio tipo. Desconhecido fica de fora. */
export function sectionKind(id: string): Kind | undefined {
  const kind = id.split(':')[0]
  return Object.hasOwn(ICONS, kind) ? (kind as Kind) : undefined
}

export type SectionInfo = { label: string; about: string; icon: LucideIcon }

export function useSectionInfo() {
  const { t } = useTranslation()
  return ({ id, name }: Section): SectionInfo => {
    const kind = sectionKind(id) ?? 'list'
    const label =
      kind === 'list'
        ? t('home.list', { name: name ?? '' })
        : kind === 'releases'
          ? t('releases.title')
          : t(`home.${kind}`)
    return { label, about: t(`home.about.${kind}`), icon: ICONS[kind] }
  }
}
