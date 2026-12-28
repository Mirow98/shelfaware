// Seções e ordem: arrastando ou pelas setas. Cada mudança já fica gravada.
import { ChevronDown, ChevronUp, GripVertical, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useListWrites, type ListDetail, type ListItem } from '../../app/lists'
import { useNotify } from '../../app/notify'
import { MediaIcon } from '../icons'
import { Poster } from '../Poster'
import { itemName } from './text'

type Group = { key: string; id: number | null; name: string; items: ListItem[] }

const SQUARE = 'grid size-11 flex-none place-items-center rounded-lg text-soft hover:bg-control'
const BUTTON = 'flex h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold'

const groupsOf = (list: ListDetail): Group[] =>
  list.sections.map((section, index) => ({
    key: section.id === null ? `new-${index}` : String(section.id),
    id: section.id,
    name: section.name,
    items: section.items,
  }))

/** Tira o título de onde está e o põe na posição de uma seção. */
function placed(groups: Group[], item: ListItem, to: string, at: number): Group[] {
  return groups.map((group) => {
    const items = group.items.filter((one) => one.id !== item.id)
    if (group.key === to) items.splice(at, 0, item)
    return { ...group, items }
  })
}

export function Organize({ list, onClose }: { list: ListDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const writes = useListWrites()
  const [groups, setGroups] = useState(() => groupsOf(list))
  const [said, setSaid] = useState('')
  const [armed, setArmed] = useState<number | null>(null)
  const dragged = useRef<ListItem | null>(null)
  const added = useRef(0)

  const pending = useRef(false)
  useEffect(() => {
    pending.current = writes.pending
  }, [writes.pending])
  useEffect(() => {
    // Com uma gravação a caminho, a tela já está adiante do que chegou.
    if (!pending.current) setGroups(groupsOf(list))
  }, [list])

  const save = (next: Group[]) => {
    setGroups(next)
    void writes.arrange(
      list.id,
      next.map(({ id, name, items }) => ({ id, name, items: items.map((item) => item.id) })),
    )
  }

  const announce = (next: Group[], item: ListItem) => {
    const group = next.find((one) => one.items.includes(item))!
    setSaid(t('lists.org.moved', { title: itemName(item, t), position: group.items.indexOf(item) + 1, total: group.items.length }))
  }

  const step = (group: number, item: ListItem, by: 1 | -1) => {
    const items = groups[group].items
    const to = items.indexOf(item) + by
    let next: Group[]
    if (to >= 0 && to < items.length) next = placed(groups, item, groups[group].key, to)
    else if (groups[group + by]) next = placed(groups, item, groups[group + by].key, by > 0 ? 0 : groups[group + by].items.length)
    else return
    announce(next, item)
    save(next)
  }

  const takeOut = (item: ListItem) => {
    const before = groups
    setGroups(groups.map((group) => ({ ...group, items: group.items.filter((one) => one !== item) })))
    void writes.takeOut(list.id, item.id)
    notify(t('lists.org.removed', { title: itemName(item, t) }), {
      label: t('common.undo'),
      run: () => {
        setGroups(before)
        void writes.add(list.id, { item_id: item.id }).then(() =>
          writes.arrange(
            list.id,
            before.map(({ id, name, items }) => ({ id, name, items: items.map((one) => one.id) })),
          ),
        )
      },
    })
  }

  const dissolve = (index: number) => {
    const into = index ? index - 1 : 1
    save(
      groups
        .map((group, at) => (at === into ? { ...group, items: index ? [...group.items, ...groups[index].items] : [...groups[index].items, ...group.items] } : group))
        .filter((_, at) => at !== index),
    )
  }

  const drop = (event: DragEvent, to: string, before?: ListItem) => {
    event.preventDefault()
    event.stopPropagation()
    const item = dragged.current
    dragged.current = null
    setArmed(null)
    if (!item || item === before) return
    const target = groups.find((group) => group.key === to)!
    const rest = target.items.filter((one) => one !== item)
    // Descendo, cai depois de onde se soltou; subindo, antes.
    const down = before && target.items.includes(item) && target.items.indexOf(item) < target.items.indexOf(before)
    const at = before ? rest.indexOf(before) + (down ? 1 : 0) : rest.length
    const next = placed(groups, item, to, at)
    announce(next, item)
    save(next)
  }

  const label = (group: Group, index: number) => group.name || (groups.length === 1 ? t('lists.org.end') : t('lists.org.numbered', { n: index + 1 }))

  return (
    <div className="flex flex-col gap-3">
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <div className="flex flex-wrap items-center gap-2.5">
        <p className="flex-[1_1_16rem] text-soft">{t('lists.org.hint')}</p>
        <button
          type="button"
          onClick={() => save([...groups, { key: `added-${added.current++}`, id: null, name: t('lists.org.newSection'), items: [] }])}
          className={`${BUTTON} bg-control hover:bg-selected`}
        >
          <Plus size={16} aria-hidden="true" />
          {t('lists.org.newSection')}
        </button>
        <button type="button" onClick={onClose} className={`${BUTTON} bg-ink text-sidebar`}>
          {t('lists.org.ready')}
        </button>
      </div>
      {groups.map((group, index) => (
        <section
          key={group.key}
          aria-label={group.name || t('lists.org.numbered', { n: index + 1 })}
          className="rounded-xl bg-panel"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => drop(event, group.key)}
        >
          <div className="flex items-center gap-2 border-b border-board py-2 pr-2 pl-3">
            <input
              aria-label={t('lists.org.sectionName')}
              placeholder={t('lists.org.unnamed')}
              maxLength={100}
              value={group.name}
              onChange={(event) => setGroups(groups.map((one) => (one === group ? { ...one, name: event.target.value } : one)))}
              onBlur={() => group.name !== (list.sections[index]?.name ?? '') && save(groups)}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              className="h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 font-bold hover:bg-control focus:bg-control"
            />
            <button type="button" disabled={groups.length === 1} onClick={() => dissolve(index)} className={`${BUTTON} flex-none text-soft hover:bg-control disabled:opacity-40`}>
              {t('lists.org.dissolve')}
            </button>
          </div>
          <ul className="py-1 pl-2">
            {group.items.map((item) => {
              const title = itemName(item, t)
              return (
                <li
                  key={item.id}
                  draggable={armed === item.id}
                  onDragStart={(event) => {
                    dragged.current = item
                    event.dataTransfer.effectAllowed = 'move'
                    // O Firefox só arrasta o que leva algum dado.
                    event.dataTransfer.setData('text/plain', title)
                  }}
                  onDragEnd={() => setArmed(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => drop(event, group.key, item)}
                  className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto_2.75rem] items-center gap-2 py-1.5 pr-2 md:grid-cols-[2.75rem_2.5rem_minmax(0,1fr)_12rem_auto_2.75rem] md:gap-3"
                >
                  <span
                    aria-hidden="true"
                    onPointerDown={() => setArmed(item.id)}
                    onPointerUp={() => setArmed(null)}
                    className="hidden h-11 cursor-grab place-items-center text-quiet md:grid"
                  >
                    <GripVertical size={18} />
                  </span>
                  <div className="w-9">
                    <Poster title={{ ...item, title }} bare />
                  </div>
                  <div className="min-w-0">
                    <strong className="block truncate font-semibold">{title}</strong>
                    <span className="flex items-center gap-1.5 text-sm text-quiet">
                      <MediaIcon type={item.media_type} size={13} />
                      <span className="truncate">{t(`mediaOne.${item.media_type}`)}</span>
                    </span>
                  </div>
                  <select
                    aria-label={t('lists.org.sectionOf', { title })}
                    value={group.key}
                    onChange={(event) => {
                      const to = groups.find((one) => one.key === event.target.value)!
                      save(placed(groups, item, to.key, to.items.length))
                    }}
                    className="h-11 min-w-0 rounded-lg bg-control px-2 text-sm max-md:col-start-2 max-md:col-end-[-1] max-md:row-start-2"
                  >
                    {groups.map((one, at) => (
                      <option key={one.key} value={one.key}>
                        {label(one, at)}
                      </option>
                    ))}
                  </select>
                  <div className="flex">
                    <button type="button" aria-label={t('lists.org.up', { title })} onClick={() => step(index, item, -1)} className={SQUARE}>
                      <ChevronUp size={18} aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={t('lists.org.down', { title })} onClick={() => step(index, item, 1)} className={SQUARE}>
                      <ChevronDown size={18} aria-hidden="true" />
                    </button>
                  </div>
                  <button type="button" aria-label={t('lists.org.remove', { title })} onClick={() => takeOut(item)} className={SQUARE}>
                    <X size={18} aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
