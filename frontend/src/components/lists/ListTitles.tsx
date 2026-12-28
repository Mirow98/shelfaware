// As capas de uma lista, seção por seção, com o que falta de cada uma.
import { DndContext, DragOverlay, MeasuringStrategy, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useListWrites, type ListDetail, type ListItem } from '../../app/lists'
import { useNotify } from '../../app/notify'
import { formatMinutes } from '../../app/record'
import { useElementWidth } from '../../app/useElementWidth'
import { sectionDrop, under, useDragOrder, type Group } from './dragging'
import { CoverLink } from '../CoverLink'
import { mediaColor } from '../media'
import { Poster } from '../Poster'
import { useAskWhen } from '../title/useAskWhen'
import { inPart, type Part, waits } from './media'
import { dayText, itemName, premiereText } from './text'
import { Wood } from './shelf'

/** Os que se concluem de uma vez. Séries e temporadas, episódio por episódio. */
const FINISHABLE = ['movie', 'anime', 'game', 'manga', 'book', 'comic', 'boardgame']

const COVER = 170
/** Segurar para arrastar no toque; um toque curto abre e o deslizar rola. */
const HOLD = { delay: 250, tolerance: 8 }

type Props = { list: ListDetail; part: Part; running: boolean }

export function ListTitles({ list, part, running }: Props) {
  const { t } = useTranslation()
  const notify = useNotify()
  const writes = useListWrites()
  const { ask, dialog } = useAskWhen()
  const [ref, width] = useElementWidth()
  const columns = Math.max(3, Math.floor(width / COVER))
  // Em "Faltam" e "Feitos" parte da ordem está escondida: ali não se arrasta.
  const movable = !list.automatic && !list.closed && part === 'all'
  const drag = useDragOrder(list)
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 8 } })
  const touch = useSensor(TouchSensor, { activationConstraint: HOLD })
  // Sempre os dois, que a biblioteca não aceita outra quantidade: quem não se move é a capa.
  const sensors = useSensors(mouse, touch)

  const finish = (item: ListItem) => {
    const title = itemName(item, t)
    const { start, end, count_before } = list.goal!
    ask({
      heading: title,
      question: t('when.question'),
      run: async (date) => {
        if (!(await writes.finish(item, date))) return
        const day = date?.slice(0, 10)
        const counts = day ? day <= end && (count_before || day >= start) : count_before
        notify(t(counts ? 'lists.item.counted' : 'lists.item.outside', { title }))
      },
    })
  }

  const count = async (item: ListItem, counted: boolean) => {
    if ((await writes.count(list.id, item.id, counted)) === undefined) return
    if (!counted) return
    notify(t('lists.item.counted', { title: itemName(item, t) }), {
      label: t('common.undo'),
      run: () => void writes.count(list.id, item.id, false),
    })
  }

  const sections = drag.groups
    .map((section) => ({ ...section, shown: section.items.filter((item) => inPart(item, part, !!list.goal)) }))
    // Arrastando, as seções vazias aparecem para receber.
    .filter((section) => section.shown.length || drag.active)

  return (
    <div ref={ref} className="flex flex-col gap-5">
      {!sections.length && <p className="rounded-xl bg-panel px-4 py-10 text-center text-quiet">{t('lists.emptyPart')}</p>}
      <DndContext
        sensors={sensors}
        collisionDetection={under}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        {...drag.handlers}
      >
        {sections.map((section) => (
          <Section key={section.key} section={section} name={section.name || t('lists.all')} dragging={!!drag.active}>
            {section.name && (
              <div className="mb-2 flex items-baseline gap-2.5">
                <h2 className="text-lg font-bold break-words">{section.name}</h2>
                <span className="flex-none text-sm text-quiet">
                  {t('lists.done', { done: section.items.filter((item) => item.done).length, total: section.items.filter((item) => !waits(item, !!list.goal)).length })}
                </span>
              </div>
            )}
            <SortableContext items={section.shown.map((item) => item.id)} strategy={rectSortingStrategy}>
              <ul className="grid gap-y-5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                {section.shown.map((item) => (
                  <Item key={item.id} item={item} list={list} movable={movable} running={running} onFinish={finish} onCount={count} />
                ))}
                {!section.shown.length && (
                  <li className="col-span-full grid min-h-32 place-items-center rounded-lg border-2 border-dashed border-board text-sm text-quiet">
                    {t('lists.dropHere')}
                  </li>
                )}
                {/* A tábua vai até o fim da fileira. */}
                {!!section.shown.length &&
                  Array.from({ length: (columns - (section.shown.length % columns)) % columns }, (_, index) => (
                    <li key={`empty-${index}`} aria-hidden="true" className="max-md:hidden">
                      <div className="bg-shelf-back px-1.5 pt-3 md:px-2.5">
                        <div className="aspect-2/3" />
                      </div>
                      <Wood />
                    </li>
                  ))}
              </ul>
            </SortableContext>
          </Section>
        ))}
        <DragOverlay dropAnimation={null}>
          {drag.active && (
            <div className="rotate-2 cursor-grabbing px-1.5 opacity-95 shadow-2xl md:px-2.5">
              <Poster title={{ ...drag.active, title: itemName(drag.active, t) }} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {dialog}
    </div>
  )
}

type SectionProps = { section: Group; name: string; dragging: boolean; children: ReactNode }

/** Uma seção que recebe capas; a que está sob o arrasto se destaca. */
function Section({ section, name, dragging, children }: SectionProps) {
  const { setNodeRef, isOver, over } = useDroppable({ id: sectionDrop(section.key) })
  const within = isOver || (dragging && section.items.some((item) => item.id === over?.id))
  return (
    <section ref={setNodeRef} aria-label={name} className={`rounded-lg ${within ? 'outline-2 outline-offset-4 outline-ink/60' : ''}`}>
      {children}
    </section>
  )
}

type ItemProps = {
  item: ListItem
  list: ListDetail
  movable: boolean
  running: boolean
  onFinish: (item: ListItem) => void
  onCount: (item: ListItem, counted: boolean) => void
}

function Item({ item, list, movable, running, onFinish, onCount }: ItemProps) {
  const { t, i18n } = useTranslation()
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !movable })
  const name = itemName(item, t)
  const day = item.done ? item.done_on : item.finished_before ? item.finished_before_on : null
  const past = item.done || item.finished_before

  const verb = item.media_type === 'game' ? 'played' : 'watched'
  // Numa meta que já acabou, o que não saiu nela não tem mais estreia a esperar.
  const missed = !!list.goal && list.goal.end < list.today
  const line = past
    ? day
      ? t(`lists.item.${verb}On`, { date: dayText(day, list.today, i18n.language, true) })
      : t('lists.item.completed')
    : item.unreleased
      ? missed
        ? t('lists.item.notInTime')
        : premiereText(item.release_date, list.today, i18n.language, t)
      : item.minutes_left
        ? formatMinutes(item.minutes_left, t)
        : t(`mediaOne.${item.media_type}`)

  let action: { text: string; label: string; run: () => void } | null = null
  if (running && item.counted) {
    action = { text: t('lists.item.uncount'), label: t('lists.item.uncountOf', { title: name }), run: () => onCount(item, false) }
  } else if (running && !item.done && item.finished_before) {
    action = { text: t('lists.item.count'), label: t('lists.item.countOf', { title: name }), run: () => onCount(item, true) }
  } else if (running && !item.done && !item.unreleased && FINISHABLE.includes(item.media_type)) {
    action = { text: t('lists.item.mark'), label: t('lists.item.markOf', { title: name }), run: () => onFinish(item) }
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // Onde a capa vai cair fica o vão dela.
      className={`min-w-0 ${isDragging ? 'opacity-30' : ''}`}
    >
      <div
        {...(movable ? listeners : {})}
        // O arrasto próprio do link e da imagem disputaria com este.
        onDragStart={(event) => event.preventDefault()}
        onContextMenu={(event) => {
          if (movable && (event.nativeEvent as PointerEvent).pointerType === 'touch') event.preventDefault()
        }}
        className={`bg-shelf-back px-1.5 pt-3 md:px-2.5 ${movable ? 'select-none [-webkit-touch-callout:none]' : ''}`}
      >
        <CoverLink item={item} label={name} className="block rounded-t">
          <Poster title={{ ...item, title: name }} />
        </CoverLink>
      </div>
      <Wood>
        <div className="mx-1 h-1 rounded-full" style={{ background: mediaColor(item.media_type) }} />
      </Wood>
      <div className="px-1.5 pt-2 md:px-2.5">
        <p className="truncate text-sm font-semibold" title={name}>
          {name}
        </p>
        {list.goal && !list.closed && item.ends_late && (
          <p className="text-[13px] leading-tight text-[#f7c46c]">{t('lists.item.endsLate')}</p>
        )}
        <div className="flex min-h-11 flex-wrap items-center gap-x-1.5 gap-y-1">
          {item.done && (
            <>
              <Check size={14} strokeWidth={3} aria-hidden="true" className="flex-none text-[#5fd39a]" />
              <span className="sr-only">{t('lists.item.completed')}</span>
            </>
          )}
          <span className="min-w-20 flex-1 text-[13px] leading-tight text-quiet">{line}</span>
          {action && (
            <button
              type="button"
              aria-label={action.label}
              onClick={action.run}
              className="min-h-10 flex-none rounded-lg bg-control px-2.5 text-[13px] font-semibold hover:bg-selected"
            >
              {action.text}
            </button>
          )}
        </div>
      </div>
    </li>
  )
}
