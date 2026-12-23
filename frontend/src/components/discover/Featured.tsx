// O destaque: uma sugestão por vez. Respondida, sai e a próxima toma o lugar.
import { Ban, BookmarkPlus, Check, ChevronLeft, ChevronRight, Sparkles, type LucideIcon } from 'lucide-react'
import { useRef, useState, type CSSProperties, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { keyOf, type Answers, type Featured as Item, type Reply, type Target, type Undo } from '../../app/discover'
import { useFittingLines } from '../../app/useFittingLines'
import { CoverLink } from '../CoverLink'
import { coverColors } from '../media'
import { Poster } from '../Poster'
import { deepColor } from './colors'
import { SeenForm } from './SeenForm'
import { doneText, metaText, reasonText } from './text'

/** A última resposta, para dizer o que foi feito e desfazer. */
type Last = { title: Target; kind: Reply['kind']; undo: Promise<Undo | null> }

export function Featured({ items, answers }: { items: Item[]; answers: Answers }) {
  const { t, i18n } = useTranslation()
  const [position, setPosition] = useState(0)
  const [asking, setAsking] = useState<string | null>(null)
  const [last, setLast] = useState<Last | null>(null)
  const [synopsis, lines] = useFittingLines(3)
  const wantButton = useRef<HTMLButtonElement>(null)
  const seenButton = useRef<HTMLButtonElement>(null)

  /** Fecha o "Já vi" e devolve o foco, que o formulário levaria junto. */
  const close = () => {
    flushSync(() => setAsking(null))
    ;(seenButton.current ?? wantButton.current)?.focus()
  }

  // A ordem em que os títulos chegaram se mantém: uma releitura, depois de uma
  // resposta, não troca o card que já está na tela.
  const keys = items.map(keyOf)
  const [order, setOrder] = useState(keys)
  const unseen = keys.filter((key) => !order.includes(key))
  if (unseen.length) setOrder([...order, ...unseen])

  const byKey = new Map(items.map((item) => [keyOf(item), item]))
  const shown = (answered?: string) =>
    order.flatMap((key) => (key !== answered && !answers.replies.has(key) ? (byKey.get(key) ?? []) : []))
  const pool = shown()
  const index = pool.length ? ((position % pool.length) + pool.length) % pool.length : 0
  const item = pool[index]

  const reply = (title: Item, sent: Reply) => {
    setPosition(index)
    const done: Last = { title, kind: sent.kind, undo: answers.answer(title, sent) }
    setLast(done)
    // Recusada pelo servidor: o aviso não fica dizendo que foi feito.
    void done.undo.then((undo) => undo || setLast((now) => (now === done ? null : now)))
  }

  const undo = async () => {
    if (!last) return
    setLast(null)
    const run = await last.undo
    if (!run) return
    await run()
    // Volta ao título que a resposta tirou da tela.
    // Na posição conta só o que está na lista: o título desfeito ainda pode
    // não ter voltado do servidor.
    const back = keyOf(last.title)
    const at = order.filter((key) => key === back || (byKey.has(key) && !answers.replies.has(key))).indexOf(back)
    setPosition(Math.max(0, at))
  }

  const notice = (
    <p aria-live="polite" className="flex min-h-8 min-w-0 items-center justify-center gap-1 text-[13px] @2xl:justify-start @2xl:text-sm">
      {/* Desfeita por outro caminho, como a lista do que foi dispensado, some. */}
      {last && answers.replies.has(keyOf(last.title)) && (
        <>
          <span className="min-w-0 truncate">{last.title.title}</span>
          <span className="flex-none whitespace-nowrap">{doneText(last.kind, last.title.media_type, t)}</span>
          <button type="button" onClick={() => void undo()} className="h-9 flex-none rounded-full px-3 font-bold underline">
            {t('common.undo')}
          </button>
        </>
      )}
    </p>
  )

  if (!item) {
    return (
      <section aria-label={t('discover.featured')} className="@container min-w-0">
        <div className="flex min-h-40 flex-col items-center justify-center gap-3.5 rounded-2xl border-2 border-dashed border-selected p-6 text-center text-soft @2xl:h-[364px]">
          <p>{t('discover.nothingNew')}</p>
          {notice}
        </div>
      </section>
    )
  }

  const background = deepColor(coverColors(item).background)
  const game = item.media_type === 'game'
  const key = keyOf(item)

  return (
    <section aria-label={t('discover.featured')} className="@container min-w-0">
      <div
        style={{ background, '--ink': 'var(--color-ink)', '--paper': background } as CSSProperties}
        className="grid text-(--ink) grid-cols-[104px_minmax(0,1fr)] gap-x-3 rounded-2xl p-3.5 @2xl:h-[364px] @2xl:grid-cols-[210px_minmax(0,1fr)] @2xl:grid-rows-[minmax(0,1fr)_auto] @2xl:gap-x-6 @2xl:p-6"
      >
        <CoverLink item={item} className="block self-start overflow-hidden rounded-md ring-1 ring-white/20 @2xl:row-span-2 @2xl:rounded-lg">
          {/* A capa nova não herda a falha da anterior. */}
          <Poster key={key} title={item} large />
        </CoverLink>
        <div className="flex h-44 min-w-0 flex-col overflow-hidden @2xl:h-auto @2xl:min-h-0">
          <p className="flex flex-none items-start gap-2 text-xs leading-4 @2xl:text-sm @2xl:leading-5">
            <Sparkles size={16} aria-hidden="true" className="hidden flex-none @2xl:mt-0.5 @2xl:block" />
            <span className="line-clamp-2 @2xl:line-clamp-1">{reasonText(item.reason, t, i18n.language)}</span>
          </p>
          <h2 className="mt-1 line-clamp-2 flex-none text-[22px] leading-[26px] font-extrabold @2xl:mt-2.5 @2xl:text-[32px] @2xl:leading-9 @4xl:text-[42px] @4xl:leading-[46px]">
            {item.title}
          </h2>
          <p className="mt-1.5 line-clamp-2 flex-none text-[13px] leading-[18px] opacity-85 @2xl:mt-2 @2xl:line-clamp-1 @2xl:text-sm @2xl:leading-5">
            {metaText(item, t, i18n.language)}
          </p>
          {/* Só linhas inteiras: o que sobra de altura muda com o título. */}
          <div ref={synopsis} className="mt-1.5 min-h-0 max-w-[560px] flex-1 overflow-hidden text-[13px] leading-[18px] @2xl:mt-3.5 @2xl:text-base @2xl:leading-6">
            {lines > 0 && (
              <p className="overflow-hidden [-webkit-box-orient:vertical] [display:-webkit-box]" style={{ WebkitLineClamp: lines }}>
                {item.synopsis}
              </p>
            )}
          </div>
        </div>
        <div className="col-span-2 mt-3 flex h-[152px] min-w-0 flex-col justify-between @2xl:col-span-1 @2xl:col-start-2 @2xl:mt-2 @2xl:h-auto @2xl:justify-end">
          {asking === key ? (
            <SeenForm
              game={game}
              onCancel={close}
              onDone={(date, score) => {
                reply(item, { kind: 'seen', date, score })
                close()
              }}
            />
          ) : (
            // No celular "Quero ver" fica à direita, onde o polegar alcança.
            <div className="flex flex-row-reverse gap-1.5 @2xl:flex-row @2xl:flex-wrap @2xl:gap-2">
              <Answer ref={wantButton} icon={BookmarkPlus} primary onClick={() => reply(item, { kind: 'planned' })}>
                {t(game ? 'discover.wantGame' : 'discover.want')}
              </Answer>
              {/* O que ainda não saiu não pode ter sido visto. */}
              {item.released && (
                <Answer ref={seenButton} icon={Check} onClick={() => setAsking(key)}>
                  {t(game ? 'discover.seenGame' : 'discover.seen')}
                </Answer>
              )}
              <Answer icon={Ban} onClick={() => reply(item, { kind: 'never' })}>
                {t('discover.never')}
              </Answer>
            </div>
          )}
          <div
            className={`min-w-0 flex-col gap-1 @2xl:mt-2.5 @2xl:h-10 @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:gap-3 ${asking === key ? 'hidden @2xl:flex' : 'flex'}`}
          >
            <div className="min-w-0 @2xl:flex-1">{notice}</div>
            <div className="flex flex-none items-center justify-center gap-3 @2xl:gap-1">
              <Arrow label={t('discover.previous')} icon={ChevronLeft} off={pool.length < 2} onClick={() => setPosition(index - 1)} />
              <span className="min-w-[58px] text-center text-[13px] tabular-nums">
                {t('discover.position', { n: index + 1, total: pool.length })}
              </span>
              <Arrow label={t('discover.next')} icon={ChevronRight} off={pool.length < 2} onClick={() => setPosition(index + 1)} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

type AnswerProps = { ref?: Ref<HTMLButtonElement>; icon: LucideIcon; primary?: boolean; onClick: () => void; children: string }

function Answer({ ref, icon: Icon, primary, onClick, children }: AnswerProps) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-semibold @2xl:h-11 @2xl:flex-none @2xl:flex-row @2xl:gap-2 @2xl:rounded-full @2xl:pr-[18px] @2xl:pl-[15px] @2xl:text-sm ${primary ? 'bg-(--ink) text-(--paper) hover:opacity-90' : 'bg-current/15 hover:bg-current/25'}`}
    >
      <Icon size={18} aria-hidden="true" className="flex-none" />
      {children}
    </button>
  )
}

function Arrow({ label, icon: Icon, off, onClick }: { label: string; icon: LucideIcon; off: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={off}
      onClick={onClick}
      className="grid size-11 flex-none place-items-center rounded-full bg-current/15 hover:bg-current/25 disabled:opacity-40 @2xl:size-10"
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  )
}
