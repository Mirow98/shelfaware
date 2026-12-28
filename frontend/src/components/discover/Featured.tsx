// O destaque: uma sugestão por vez. Respondida, sai e a próxima toma o lugar.
import { Ban, BookmarkPlus, Check, ChevronLeft, ChevronRight, Clock, RefreshCw, Sparkles, type LucideIcon } from 'lucide-react'
import type { CSSProperties, Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { keyOf, type Answers, type Featured as Item } from '../../app/discover'
import { useFittingLines } from '../../app/useFittingLines'
import { CoverLink } from '../CoverLink'
import { coverColors } from '../media'
import { Poster } from '../Poster'
import { deepColor } from './colors'
import { SeenForm } from './SeenForm'
import { doneText, metaText, reasonText } from './text'
import { useFeatured, type Last } from './useFeatured'

type Props = {
  items: Item[]
  answers: Answers
  /** Há outras sugestões além destas vinte: traz a próxima leva. */
  onRenew?: () => void
  renewing?: boolean
  /** Dentro de uma seção com nome próprio, o título desce um nível. */
  nested?: boolean
}

export function Featured({ items, answers, onRenew, renewing, nested }: Props) {
  const Title = nested ? 'h3' : 'h2'
  const { t, i18n } = useTranslation()
  const { item, index, total, step, asking, ask, close, reply, last, undo, wantButton, seenButton } = useFeatured(
    items,
    answers,
  )
  const [synopsis, lines] = useFittingLines(3)

  const notice = (
    <DoneNotice
      last={last}
      onUndo={() => void undo()}
      className="min-h-8 justify-center text-[13px] @2xl:justify-start @2xl:text-sm"
    />
  )
  const renew = onRenew && (
    <button
      type="button"
      title={t('discover.renewHelp')}
      disabled={renewing}
      onClick={onRenew}
      className="flex h-11 flex-none items-center gap-1.5 rounded-full bg-current/15 pr-3.5 pl-3 text-[13px] font-semibold hover:bg-current/25 disabled:opacity-40 @2xl:h-10"
    >
      <RefreshCw size={16} aria-hidden="true" />
      {t('discover.renew')}
    </button>
  )

  if (!item) {
    return (
      <section aria-label={t('discover.featured')} className="@container min-w-0">
        <div className="flex min-h-40 flex-col items-center justify-center gap-3.5 rounded-2xl border-2 border-dashed border-selected p-6 text-center text-soft @2xl:h-[364px]">
          <p>{t('discover.nothingNew')}</p>
          {renew}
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
          <Title className="mt-1 line-clamp-2 flex-none text-[22px] leading-[26px] font-extrabold @2xl:mt-2.5 @2xl:text-[32px] @2xl:leading-9 @4xl:text-[42px] @4xl:leading-[46px]">
            {item.title}
          </Title>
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
          {asking ? (
            <SeenForm
              game={game}
              onCancel={close}
              onDone={(date, score) => {
                reply(item, { kind: 'seen', date, score })
                close()
              }}
            />
          ) : (
            // No celular o botão de guardar para depois fica à direita, onde o polegar alcança.
            <div className="flex flex-row-reverse gap-1.5 @2xl:flex-row @2xl:flex-wrap @2xl:gap-2">
              <Answer ref={wantButton} icon={BookmarkPlus} primary onClick={() => reply(item, { kind: 'planned' })}>
                {t('status.Planning', { context: item.media_type })}
              </Answer>
              {/* O que ainda não saiu não pode ter sido visto. */}
              {item.released && (
                <Answer ref={seenButton} icon={Check} onClick={ask}>
                  {t(game ? 'discover.seenGame' : 'discover.seen')}
                </Answer>
              )}
              <Answer icon={Clock} onClick={() => reply(item, { kind: 'later' })}>
                {t('discover.later')}
              </Answer>
              <Answer icon={Ban} onClick={() => reply(item, { kind: 'never' })}>
                {t('discover.never')}
              </Answer>
            </div>
          )}
          <div
            className={`min-w-0 flex-col gap-1 @2xl:mt-2.5 @2xl:h-10 @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:gap-3 ${asking ? 'hidden @2xl:flex' : 'flex'}`}
          >
            <div className="min-w-0 @2xl:flex-1">{notice}</div>
            <div className="flex flex-none items-center justify-center gap-3 @2xl:gap-1">
              <Arrows index={index} total={total} onStep={step} />
              {renew}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/** O que foi feito com a última sugestão, e o "Desfazer". */
function DoneNotice({ last, onUndo, className }: { last: Last | null; onUndo: () => void; className: string }) {
  const { t } = useTranslation()
  return (
    <p aria-live="polite" className={`flex min-w-0 items-center gap-1 ${className}`}>
      {last && (
        <>
          <span className="min-w-0 truncate">{last.title.title}</span>
          <span className="flex-none whitespace-nowrap">{doneText(last.kind, last.title.media_type, t)}</span>
          <button type="button" onClick={onUndo} className="h-9 flex-none rounded-full px-3 font-bold underline">
            {t('common.undo')}
          </button>
        </>
      )}
    </p>
  )
}

function Arrows({ index, total, onStep }: { index: number; total: number; onStep: (by: number) => void }) {
  const { t } = useTranslation()
  return (
    <>
      <Arrow label={t('discover.previous')} icon={ChevronLeft} off={total < 2} onClick={() => onStep(-1)} />
      <span className="min-w-[52px] text-center text-[13px] tabular-nums">
        {t('discover.position', { n: index + 1, total })}
      </span>
      <Arrow label={t('discover.next')} icon={ChevronRight} off={total < 2} onClick={() => onStep(1)} />
    </>
  )
}

type AnswerProps = { ref?: Ref<HTMLButtonElement>; icon: LucideIcon; primary?: boolean; onClick: () => void; children: string }

function Answer({ ref, icon: Icon, primary, onClick, children }: AnswerProps) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-0.5 text-center text-xs leading-[14px] font-semibold @2xl:h-11 @2xl:flex-none @2xl:flex-row @2xl:gap-2 @2xl:rounded-full @2xl:pr-4 @2xl:pl-3.5 @2xl:text-sm ${primary ? 'bg-(--ink) text-(--paper) hover:opacity-90' : 'bg-current/15 hover:bg-current/25'}`}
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
