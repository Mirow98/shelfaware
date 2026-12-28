// Pôr títulos numa lista: os da biblioteca e os do catálogo online.
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../api/client'
import { resultLine, useCatalogue } from '../../app/catalogue'
import { useListWrites, type ListAdd, type ListDetail, type ListItem } from '../../app/lists'
import { formatMinutes } from '../../app/record'
import { HttpError, unwrap, useMe } from '../../app/session'
import type { MediaType } from '../../routes/library-search'
import { Poster } from '../Poster'
import { Chip } from '../ui/chip'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { paceOf } from './pace'
import { dayText, rateText } from './text'

const TYPING = 250
const SHOWN = 30
const FIELD = 'h-11 w-full min-w-0 rounded-lg bg-control px-3 text-base placeholder:text-quiet'

type Row = {
  key: string
  media_type: MediaType
  title: string
  /** O nome em inglês, quando é outro. */
  english?: string
  image: string | null
  line: string
  /** O item dele na lista, quando já está nela. */
  listed?: ListItem
  add: ListAdd
}

export function AddDialog({ list, onClose }: { list: ListDetail; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const me = useMe()
  const writes = useListWrites()
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  // O catálogo só é consultado a pedido, com o texto daquele momento.
  const [asked, setAsked] = useState('')
  const [kind, setKind] = useState<MediaType>(() => (me.last_search_type || me.media_types[0]) as MediaType)
  const [section, setSection] = useState<number | null>(list.sections.at(-1)?.id ?? null)

  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), TYPING)
    return () => clearTimeout(timer)
  }, [typed])

  const library = useQuery({
    queryKey: ['library', 'choose', q],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/library/', { params: { query: { q: q || undefined, limit: SHOWN, sort: 'added' } } })),
    placeholderData: keepPreviousData,
  })
  const catalogue = useCatalogue(kind, asked)

  const items = list.sections.flatMap((one) => one.items)
  const byItem = new Map(items.map((item) => [item.id, item]))
  const byTitle = new Map(items.map((item) => [`${item.media_type}/${item.source}/${item.media_id}`, item]))

  const mine: Row[] = (library.data?.results ?? []).map((title) => ({
    key: `item-${title.id}`,
    media_type: title.media_type as MediaType,
    title: title.title,
    english: title.english,
    image: title.image,
    line: `${t(`mediaOne.${title.media_type}`)}, ${t(`status.${title.status}`, { context: title.media_type })}`,
    listed: byItem.get(title.id),
    add: { item_id: title.id, section },
  }))
  const online: Row[] = (asked ? (catalogue.data?.pages.flatMap((page) => page.results) ?? []) : [])
    // O que já é da biblioteca aparece em cima.
    .filter((result) => !result.item_id || !mine.some((row) => row.add.item_id === result.item_id))
    .map((result) => ({
      key: `${result.source}-${result.media_id}`,
      media_type: result.media_type as MediaType,
      title: result.title,
      english: result.english,
      image: result.image,
      line: resultLine(result, t),
      listed: byTitle.get(`${result.media_type}/${result.source}/${result.media_id}`),
      add: { title: { media_type: result.media_type as MediaType, source: result.source, media_id: result.media_id }, section },
    }))

  const search = (event: FormEvent) => {
    event.preventDefault()
    setQ(typed.trim())
    setAsked(typed.trim())
  }

  let pace = list.minutes_left ? t('lists.add.timeLeft', { time: formatMinutes(list.minutes_left, t) }) : ''
  if (list.goal && !list.closed) {
    const now = paceOf({ ...list, goal: list.goal }, list.today)
    pace = now.need
      ? t(now.minutesPerDay ? 'lists.add.pace' : 'lists.add.paceNoTime', {
          date: dayText(list.goal.end, list.today, i18n.language),
          rate: rateText(now.need, t),
          time: formatMinutes(now.minutesPerDay, t),
        })
      : ''
  }

  const rows = (found: Row[]) => (
    <ul>
      {found.map((row) => (
        <li key={row.key} className="flex items-center gap-3 border-t border-board py-1.5">
          <div className="w-10 flex-none">
            <Poster title={row} bare />
          </div>
          <div className="min-w-0 flex-1">
            <strong className="block truncate font-semibold">{row.title}</strong>
            {row.english && <span className="block truncate text-sm text-soft">{row.english}</span>}
            <span className="block truncate text-sm text-quiet">{row.line}</span>
          </div>
          <button
            type="button"
            disabled={writes.pending}
            aria-pressed={!!row.listed}
            aria-label={t(row.listed ? 'lists.add.removeOf' : 'lists.add.addOf', { title: row.title })}
            onClick={() => void (row.listed ? writes.takeOut(list.id, row.listed.id) : writes.add(list.id, row.add))}
            className={`flex h-11 flex-none items-center gap-2 rounded-lg px-3 text-sm font-semibold ${row.listed ? 'text-soft hover:bg-control' : 'bg-control hover:bg-selected'}`}
          >
            {row.listed ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {t(row.listed ? 'lists.add.inList' : 'lists.add.add')}
          </button>
        </li>
      ))}
    </ul>
  )

  // Sem nada na biblioteca, buscar no catálogo é o que há a fazer.
  const none = !!library.data && !mine.length

  const provider = catalogue.error instanceof HttpError ? catalogue.error.provider : undefined

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel wide top title={t('lists.addTitles')} description={t('lists.add.about')} closeLabel={t('common.close')}>
        <div className="flex flex-col gap-3">
          <form onSubmit={search}>
            <input
              type="search"
              aria-label={t('lists.add.search')}
              placeholder={t('lists.add.placeholder')}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className={FIELD}
            />
          </form>
          {list.sections.length > 1 && (
            <label className="flex items-center gap-2.5 text-sm font-semibold">
              <span className="flex-none">{t('lists.add.put')}</span>
              <select className={FIELD} value={section ?? ''} onChange={(event) => setSection(Number(event.target.value) || null)}>
                {list.sections.map((one, index) => (
                  <option key={one.id ?? index} value={one.id ?? ''}>
                    {one.name || t('lists.org.numbered', { n: index + 1 })}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <section aria-label={t('lists.add.library')}>
          <h3 className="pb-1 text-sm font-semibold text-quiet">{t('lists.add.library')}</h3>
          {rows(mine)}
          {none && (
            <div className="flex flex-wrap items-center gap-2.5 py-2">
              <p className="text-quiet">{t('lists.add.nothing')}</p>
              {q && asked !== q && (
                <button type="button" onClick={() => setAsked(q)} className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
                  {t('lists.add.searchCatalogue')}
                </button>
              )}
            </div>
          )}
        </section>

        {q && (
          <section aria-label={t('lists.add.catalogue')} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-quiet">{t('lists.add.catalogue')}</h3>
            <div role="group" aria-label={t('lists.add.kind')} className="flex flex-wrap gap-2">
              {(me.media_types as MediaType[]).map((type) => (
                <Chip key={type} on={type === kind} onClick={() => setKind(type)}>
                  {t(`media.${type}`)}
                </Chip>
              ))}
            </div>
            {asked !== q && !none && (
              <button type="button" onClick={() => setAsked(q)} className="h-11 self-start rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected">
                {t('lists.add.searchCatalogue')}
              </button>
            )}
            {asked && catalogue.isFetching && !catalogue.data && <p className="text-quiet">{t('common.loading')}</p>}
            {asked && catalogue.isError && (
              <p role="alert" className="text-quiet">
                {provider ? t('online.providerFailed', { provider }) : t('online.failed')}
              </p>
            )}
            {rows(online)}
            {asked && catalogue.data && !online.length && <p className="text-quiet">{t('lists.add.nothing')}</p>}
            {asked && catalogue.hasNextPage && (
              <button
                type="button"
                disabled={catalogue.isFetchingNextPage}
                onClick={() => void catalogue.fetchNextPage()}
                className="h-11 self-center rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected"
              >
                {t(catalogue.isFetchingNextPage ? 'common.loading' : 'lists.add.more')}
              </button>
            )}
          </section>
        )}

        <div className="sticky -bottom-5 -mb-5 flex flex-wrap items-center gap-2.5 border-t border-board bg-panel py-3">
          <p aria-live="polite" className="flex-[1_1_14rem] text-sm">
            <strong className="block">{t('lists.add.count', { count: list.total })}</strong>
            <span className="text-soft">{pace}</span>
          </p>
          <button type="button" onClick={onClose} className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
            {t('lists.org.ready')}
          </button>
        </div>
      </DialogPanel>
    </DialogRoot>
  )
}
