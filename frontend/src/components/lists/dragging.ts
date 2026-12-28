// Arrastar uma capa dentro da seção e para outra (spec 0029, parte C).
import { pointerWithin, type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useListWrites, type ListDetail, type ListItem } from '../../app/lists'
import { useNotify } from '../../app/notify'
import { itemName } from './text'

export type Group = { key: string; id: number | null; name: string; items: ListItem[] }

export const sectionDrop = (key: string) => `section-${key}`

const groupsOf = (list: ListDetail): Group[] =>
  list.sections.map((section) => ({ key: String(section.id ?? 'all'), id: section.id, name: section.name, items: section.items }))

const sent = (groups: Group[]) => groups.map(({ id, name, items }) => ({ id, name, items: items.map((item) => item.id) }))

/** A capa sob o ponteiro; no vão entre elas, a seção. Fora de tudo, nada. */
export const under: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const cover = hits.find((hit) => typeof hit.id === 'number')
  return cover ? [cover] : hits.slice(0, 1)
}

const holding = (groups: Group[], over: number | string) =>
  groups.find((group) => (typeof over === 'number' ? group.items.some((item) => item.id === over) : sectionDrop(group.key) === over))

/** Passa o título para a seção do que está sob ele; na mesma seção, nada muda. */
function crossed(groups: Group[], id: number, over: number | string): Group[] {
  const from = holding(groups, id)
  const to = holding(groups, over)
  if (!from || !to || from === to) return groups
  const item = from.items.find((one) => one.id === id)!
  const at = typeof over === 'number' ? to.items.findIndex((one) => one.id === over) : to.items.length
  return groups.map((group) => {
    if (group === from) return { ...group, items: group.items.filter((one) => one !== item) }
    if (group === to) return { ...group, items: [...group.items.slice(0, at), item, ...group.items.slice(at)] }
    return group
  })
}

/** Onde o título cai: sobre outra capa da seção, toma o lugar dela. */
function dropped(groups: Group[], id: number, over: number | string): Group[] {
  const next = crossed(groups, id, over)
  if (typeof over !== 'number' || over === id) return next
  return next.map((group) => {
    const from = group.items.findIndex((item) => item.id === id)
    const to = group.items.findIndex((item) => item.id === over)
    return from < 0 || to < 0 ? group : { ...group, items: arrayMove(group.items, from, to) }
  })
}

/** O clique que o navegador solta ao fim de um arrasto não abre o título. */
function swallowClick() {
  const stop = (event: Event) => event.preventDefault()
  window.addEventListener('click', stop, true)
  return () => setTimeout(() => window.removeEventListener('click', stop, true), 0)
}

export function useDragOrder(list: ListDetail) {
  const { t } = useTranslation()
  const notify = useNotify()
  const writes = useListWrites()
  // A tela fica adiante do servidor enquanto se arrasta e grava.
  const [ahead, setAhead] = useState<{ base: ListDetail; groups: Group[] } | null>(null)
  const [active, setActive] = useState<ListItem | null>(null)
  const before = useRef<Group[]>([])
  const release = useRef<() => void>(() => {})
  const groups = ahead && (active || ahead.base === list) ? ahead.groups : groupsOf(list)

  const settle = () => {
    setActive(null)
    release.current()
  }

  const onDragStart = ({ active: held }: DragStartEvent) => {
    before.current = groups
    release.current = swallowClick()
    setAhead({ base: list, groups })
    setActive(groups.flatMap((group) => group.items).find((item) => item.id === held.id) ?? null)
  }

  const onDragOver = ({ active: held, over }: DragOverEvent) => {
    if (over) setAhead({ base: list, groups: crossed(groups, held.id as number, over.id as number | string) })
  }

  const onDragEnd = async ({ active: held, over }: DragEndEvent) => {
    const item = active
    settle()
    if (!over || !item) return setAhead(null)
    const next = dropped(groups, held.id as number, over.id as number | string)
    const previous = before.current
    if (JSON.stringify(sent(next)) === JSON.stringify(sent(previous))) return setAhead(null)
    setAhead({ base: list, groups: next })
    // A recusa já é avisada por quem grava; a capa volta.
    if ((await writes.arrange(list.id, sent(next))) === undefined) return setAhead(null)
    notify(t('lists.moved', { title: itemName(item, t) }), {
      label: t('common.undo'),
      run: () => {
        setAhead(null)
        void writes.arrange(list.id, sent(previous))
      },
    })
  }

  const onDragCancel = () => {
    settle()
    setAhead(null)
  }

  return { groups, active, handlers: { onDragStart, onDragOver, onDragEnd, onDragCancel } }
}
