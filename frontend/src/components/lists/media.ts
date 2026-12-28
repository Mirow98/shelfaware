import type { ListCard, ListItem } from '../../app/lists'
import { mediaColor } from '../media'

/** Com uma mídia escolhida no topo, ficam as listas que têm algo dela. */
export function ofMedia(list: ListCard, media: string): boolean {
  if (media === 'all') return true
  if (list.rules?.media) return list.rules.media === media
  // Uma lista vazia ainda não é de mídia nenhuma.
  return !list.total || list.media_types.includes(media)
}

/** A cor da barra: a da mídia quando a lista é de uma só. */
export const listColor = (types: string[]) => (types.length === 1 ? mediaColor(types[0]) : 'var(--color-ink)')

/** O que "Todos / Faltam / Feitos" deixa ver. */
export type Part = 'all' | 'left' | 'done'

export const inPart = (item: ListItem, part: Part, goal: boolean) =>
  part === 'all' || ((part === 'done') === item.done && !waits(item, goal))

/** O que ainda não estreou fica de fora de uma meta; nas outras listas conta (spec 0029). */
export const waits = (item: ListItem, goal: boolean) => goal && item.unreleased
