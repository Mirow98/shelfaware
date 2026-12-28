// A revisão de uma importação (spec 0025): uma pergunta por vez, sobre que
// título é um nome do serviço ou que episódio foi visto. Cada resposta é salva
// na hora; fechar no meio não perde nada.
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Check, ChevronLeft, ChevronRight, CircleHelp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import {
  serviceName,
  useBatches,
  useBatchReview,
  useTitleAnswer,
  working,
  type Doubt,
  type TitleViewings,
} from '../../app/sync'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { ChooseTitle } from './ChooseTitle'
import { EpisodePicker } from './EpisodePicker'
import { Found, Thumb } from './parts'
import { matchOf, named, PRIMARY, SECONDARY } from './shared'

export type Item =
  | { key: string; kind: 'title'; title: Doubt }
  | { key: string; kind: 'episodes'; title: TitleViewings }

const ICON_BUTTON = 'grid size-11 flex-none place-items-center rounded-full bg-control disabled:opacity-40'

/** Os itens na ordem em que apareceram, os respondidos junto, para se ver o que foi feito. */
function useItems(current: Item[]) {
  const [seen, setSeen] = useState<Item[]>([])
  const now = new Map(current.map((item) => [item.key, item]))
  const items = [
    ...seen.map((item) => now.get(item.key) ?? item),
    ...current.filter((item) => !seen.some((one) => one.key === item.key)),
  ].sort((one, other) => Number(one.kind === 'episodes') - Number(other.kind === 'episodes'))
  if (items.map((item) => item.key).join() !== seen.map((item) => item.key).join()) setSeen(items)
  return { items, open: (item: Item) => now.has(item.key) }
}

function TitleQuestion({
  title,
  answered,
  said,
  onSaid,
}: {
  title: Doubt
  answered: boolean
  said?: string
  onSaid: (text: string) => void
}) {
  const { t } = useTranslation()
  const answer = useTitleAnswer()
  const [searching, setSearching] = useState(false)
  const ignored = said === t('sync.window.ignored')

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-bold break-words">{title.name}</h3>
        <p className="text-sm text-quiet">
          {title.named_kind !== 'unknown' && `${t(`mediaOne.${title.named_kind === 'movie' ? 'movie' : 'tv'}`)} · `}
          {t('sync.review.waiting', { count: title.amount })}
        </p>
      </div>
      {answered ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-ok-bg p-3">
          <p className="min-w-40 flex-1 font-semibold text-ok">{said ?? t('sync.window.answered')}</p>
          <button
            type="button"
            onClick={() =>
              ignored ? answer.mutate({ id: title.id, action: 'restore' }) : setSearching(true)
            }
            className={SECONDARY}
          >
            {t('sync.window.change')}
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm font-semibold">{t('sync.review.which')}</p>
          <ul className="flex flex-col gap-2">
            {title.candidates.map((candidate) => (
              <li key={`${candidate.media_type}-${candidate.media_id}`} className="flex items-center gap-3 rounded-lg bg-bg p-2">
                <Thumb image={candidate.image} />
                <Found result={candidate} />
                <button
                  type="button"
                  aria-label={t('sync.choose.useOf', { title: named(candidate.title, candidate.year) })}
                  onClick={() => {
                    onSaid(named(candidate.title, candidate.year))
                    answer.mutate({
                      id: title.id,
                      action: 'choose',
                      media_type: candidate.media_type,
                      media_id: candidate.media_id,
                    })
                  }}
                  className={PRIMARY}
                >
                  {t('sync.choose.use')}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-label={t('sync.review.searchOf', { title: title.name })}
              onClick={() => setSearching(true)}
              className={SECONDARY}
            >
              {t('sync.review.search')}
            </button>
            <button
              type="button"
              aria-label={t('sync.ignoreOf', { title: title.name })}
              onClick={() => {
                onSaid(t('sync.window.ignored'))
                answer.mutate({ id: title.id, action: 'ignore' })
              }}
              className={SECONDARY}
            >
              {t('sync.ignore')}
            </button>
          </div>
        </>
      )}
      {searching && <ChooseTitle title={title} onChosen={onSaid} onClose={() => setSearching(false)} />}
    </div>
  )
}

function Index({
  items,
  open,
  selected,
  onPick,
}: {
  items: Item[]
  open: (item: Item) => boolean
  selected?: string
  onPick: (key: string) => void
}) {
  const { t } = useTranslation()
  const group = (kind: Item['kind'], label: string) => {
    const mine = items.filter((item) => item.kind === kind)
    if (!mine.length) return null
    return (
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold text-quiet uppercase">{label}</p>
        <ul className="flex flex-col gap-1">
          {mine.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                aria-current={item.key === selected}
                onClick={() => onPick(item.key)}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-control aria-[current=true]:bg-selected"
              >
                {open(item) ? (
                  <CircleHelp size={16} aria-hidden="true" className="flex-none text-warn" />
                ) : (
                  <Check size={16} aria-hidden="true" className="flex-none text-ok" />
                )}
                <span className="min-w-0 flex-1 break-words">
                  {item.title.name}
                  <span className="sr-only">{`, ${t(open(item) ? 'sync.window.open' : 'sync.window.answered')}`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <nav aria-label={t('sync.window.index')} className="hidden w-56 flex-none flex-col gap-3 md:flex">
      {group('title', t('sync.window.titles'))}
      {group('episodes', t('sync.window.episodes'))}
    </nav>
  )
}

export function ReviewDialog({ batch: id, back }: { batch: number; back?: number }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const batch = useBatches().data?.results.find((one) => one.id === id)
  const review = useBatchReview(id, !!batch && working(batch))
  const current: Item[] = [
    ...(review.data?.titles ?? []).map((title) => ({ key: `t${title.id}`, kind: 'title' as const, title })),
    ...(review.data?.episodes ?? []).map((title) => ({ key: `e${title.id}`, kind: 'episodes' as const, title })),
  ]
  const { items, open } = useItems(current)
  // `pinned`: escolhido na lista; senão, depois de respondido vem o próximo aberto.
  const [at, setAt] = useState<{ key: string; pinned: boolean }>()
  const [said, setSaid] = useState<Record<string, string>>({})
  // O foco volta para o que abriu.
  const opener = useRef(document.activeElement as HTMLElement | null)

  const from = at ? items.findIndex((item) => item.key === at.key) : -1
  const chosen = items[from]
  const selected =
    chosen && (at?.pinned || open(chosen))
      ? chosen
      : (items.slice(from + 1).find(open) ?? items.find(open) ?? chosen ?? items[0])
  const position = selected ? items.indexOf(selected) : -1
  const left = items.filter(open).length
  const pick = (key: string) => setAt({ key, pinned: true })
  const answering = (text: string) => {
    if (!selected) return
    setSaid((all) => ({ ...all, [selected.key]: text }))
    setAt({ key: selected.key, pinned: false })
  }
  const close = () => void navigate({ to: '/sincronizacao', search: back ? { batch: back } : {}, replace: true })

  let body: ReactNode
  if (review.isError) {
    body = (
      <p role="alert" className="text-sm font-semibold">
        {t('sync.error')}
      </p>
    )
  } else if (!review.data) {
    body = <p className="text-sm text-quiet">{t('common.loading')}</p>
  } else if (!selected) {
    body = <p className="text-sm text-soft">{t(batch && working(batch) ? 'sync.window.still' : 'sync.window.nothing')}</p>
  } else {
    body = (
      <div className="flex gap-4">
        <Index items={items} open={open} selected={selected.key} onPick={pick} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* No celular, um de cada vez. */}
          <div className="flex items-center gap-3 md:hidden">
            <button
              type="button"
              aria-label={t('sync.window.previous')}
              disabled={position <= 0}
              onClick={() => pick(items[position - 1].key)}
              className={ICON_BUTTON}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <p className="flex-1 text-center text-sm font-semibold">
              {t('sync.window.position', { at: position + 1, total: items.length })}
            </p>
            <button
              type="button"
              aria-label={t('sync.window.next')}
              disabled={position >= items.length - 1}
              onClick={() => pick(items[position + 1].key)}
              className={ICON_BUTTON}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
          {selected.kind === 'title' ? (
            <TitleQuestion
              key={selected.key}
              title={selected.title}
              answered={!open(selected)}
              said={said[selected.key]}
              onSaid={answering}
            />
          ) : open(selected) ? (
            <div key={selected.key} className="flex flex-col gap-3">
              <div>
                <h3 className="text-lg font-bold break-words">{selected.title.name}</h3>
                <p className="text-sm text-quiet">
                  {matchOf(selected.title) && `${matchOf(selected.title)} · `}
                  {t('sync.review.waiting', { count: selected.title.viewings.length })}
                </p>
              </div>
              <EpisodePicker batch={id} title={selected.title.id} doubtsOnly onSaid={answering} />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <h3 className="text-lg font-bold break-words">{selected.title.name}</h3>
              {matchOf(selected.title) && <p className="text-sm text-quiet">{matchOf(selected.title)}</p>}
              <p className="rounded-lg bg-ok-bg p-3 font-semibold text-ok">
                {said[selected.key] ?? t('sync.window.answered')}
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <DialogRoot open onOpenChange={(next) => !next && close()}>
      <DialogPanel
        title={t('sync.window.title')}
        description={batch ? `${serviceName(t, batch.service)} · ${formatDay(batch.created_at, i18n.language)}` : ''}
        closeLabel={t('common.close')}
        wide
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          opener.current?.focus()
        }}
      >
        {body}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-board pt-3">
          <p className="text-sm text-quiet">{t('sync.window.saved')}</p>
          <button type="button" onClick={close} className={left ? SECONDARY : PRIMARY}>
            {t(left ? 'sync.window.later' : 'sync.window.done')}
          </button>
        </div>
      </DialogPanel>
    </DialogRoot>
  )
}
