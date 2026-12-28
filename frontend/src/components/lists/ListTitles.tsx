// As capas de uma lista, seção por seção, com o que falta de cada uma.
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useListWrites, type ListDetail, type ListItem } from '../../app/lists'
import { useNotify } from '../../app/notify'
import { formatMinutes } from '../../app/record'
import { useElementWidth } from '../../app/useElementWidth'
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

type Props = { list: ListDetail; part: Part; running: boolean }

export function ListTitles({ list, part, running }: Props) {
  const { t } = useTranslation()
  const notify = useNotify()
  const writes = useListWrites()
  const { ask, dialog } = useAskWhen()
  const [ref, width] = useElementWidth()
  const columns = Math.max(3, Math.floor(width / COVER))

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

  const sections = list.sections
    .map((section) => ({ ...section, shown: section.items.filter((item) => inPart(item, part, !!list.goal)) }))
    .filter((section) => section.shown.length)

  return (
    <div ref={ref} className="flex flex-col gap-5">
      {!sections.length && <p className="rounded-xl bg-panel px-4 py-10 text-center text-quiet">{t('lists.emptyPart')}</p>}
      {sections.map((section) => (
        <section key={section.id ?? 'all'} aria-label={section.name || t('lists.all')}>
          {section.name && (
            <div className="mb-2 flex items-baseline gap-2.5">
              <h2 className="text-lg font-bold break-words">{section.name}</h2>
              <span className="flex-none text-sm text-quiet">
                {t('lists.done', { done: section.items.filter((item) => item.done).length, total: section.items.filter((item) => !waits(item, !!list.goal)).length })}
              </span>
            </div>
          )}
          <ul className="grid gap-y-5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {section.shown.map((item) => (
              <Item key={item.id} item={item} list={list} running={running} onFinish={finish} onCount={count} />
            ))}
            {/* A tábua vai até o fim da fileira. */}
            {Array.from({ length: (columns - (section.shown.length % columns)) % columns }, (_, index) => (
              <li key={`empty-${index}`} aria-hidden="true" className="max-md:hidden">
                <div className="bg-shelf-back px-1.5 pt-3 md:px-2.5">
                  <div className="aspect-2/3" />
                </div>
                <Wood />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {dialog}
    </div>
  )
}

type ItemProps = {
  item: ListItem
  list: ListDetail
  running: boolean
  onFinish: (item: ListItem) => void
  onCount: (item: ListItem, counted: boolean) => void
}

function Item({ item, list, running, onFinish, onCount }: ItemProps) {
  const { t, i18n } = useTranslation()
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
    <li className="min-w-0">
      <div className="bg-shelf-back px-1.5 pt-3 md:px-2.5">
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
