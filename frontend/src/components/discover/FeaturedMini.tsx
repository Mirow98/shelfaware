// O destaque do Início: o mesmo da tela, num card estreito e de altura fixa.
import { Ban, BookmarkPlus, Check, Clock, RefreshCw, type LucideIcon } from 'lucide-react'
import type { CSSProperties, Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { keyOf, type Answers, type Featured as Item } from '../../app/discover'
import { useFittingLines } from '../../app/useFittingLines'
import { CoverLink } from '../CoverLink'
import { coverColors } from '../media'
import { Poster } from '../Poster'
import { deepColor } from './colors'
import { Arrows, DoneNotice } from './Featured'
import { SeenForm } from './SeenForm'
import { durationText, reasonText } from './text'
import { useFeatured } from './useFeatured'

type Props = { items: Item[]; answers: Answers; onRenew?: () => void; renewing?: boolean }

export function FeaturedMini({ items, answers, onRenew, renewing }: Props) {
  const { t, i18n } = useTranslation()
  const { item, index, total, step, asking, ask, close, reply, last, undo, wantButton, seenButton } = useFeatured(
    items,
    answers,
  )
  const [synopsis, lines] = useFittingLines(2)

  const renew = onRenew && (
    <button
      type="button"
      aria-label={t('discover.renew')}
      title={t('discover.renewHelp')}
      disabled={renewing}
      onClick={onRenew}
      className="ml-auto grid size-10 flex-none place-items-center rounded-full bg-current/15 hover:bg-current/25 disabled:opacity-40"
    >
      <RefreshCw size={16} aria-hidden="true" />
    </button>
  )

  if (!item) {
    return (
      <section aria-label={t('discover.featured')} className="@container min-w-0">
        <div className="flex h-[280px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-selected p-6 text-center text-sm text-soft">
          <p>{t('discover.nothingNew')}</p>
          {renew && <div className="flex">{renew}</div>}
          <DoneNotice last={last} onUndo={() => void undo()} className="justify-center text-[13px]" />
        </div>
      </section>
    )
  }

  const background = deepColor(coverColors(item).background)
  const game = item.media_type === 'game'

  return (
    <section aria-label={t('discover.featured')} className="@container min-w-0">
      <div
        style={{ background, '--ink': 'var(--color-ink)', '--paper': background } as CSSProperties}
        className="flex h-[280px] min-w-0 flex-col gap-2 overflow-hidden rounded-2xl p-3.5 text-(--ink)"
      >
        {asking ? (
          <div className="flex h-full flex-col justify-center gap-3">
            <p className="truncate text-base font-extrabold">{item.title}</p>
            <SeenForm
              game={game}
              onCancel={close}
              onDone={(date, score) => {
                reply(item, { kind: 'seen', date, score })
                close()
              }}
            />
          </div>
        ) : (
          <>
            <div className="flex h-[150px] flex-none gap-3">
              <CoverLink item={item} className="block w-[100px] flex-none self-start overflow-hidden rounded-md ring-1 ring-white/20">
                <Poster key={keyOf(item)} title={item} />
              </CoverLink>
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="line-clamp-2 flex-none text-xs leading-4 opacity-90">
                  {reasonText(item.reason, t, i18n.language)}
                </p>
                <h3 className="mt-1 line-clamp-2 flex-none text-[19px] leading-[22px] font-extrabold">{item.title}</h3>
                <p className="mt-1 line-clamp-1 flex-none text-xs leading-4 opacity-85">
                  {[t(`mediaOne.${item.media_type}`), item.year, durationText(item, t, true)].filter(Boolean).join(' · ')}
                </p>
                <div className="mt-auto flex items-center gap-0.5">
                  <Arrows index={index} total={total} onStep={step} />
                  {renew}
                </div>
              </div>
            </div>
            {/* O mesmo lugar para a sinopse e para o que foi feito. */}
            <div className="h-9 flex-none text-xs leading-[18px]">
              {last ? (
                <DoneNotice last={last} onUndo={() => void undo()} className="h-9" />
              ) : (
                <div ref={synopsis} className="h-9 overflow-hidden">
                  {lines > 0 && (
                    <p className="overflow-hidden [-webkit-box-orient:vertical] [display:-webkit-box]" style={{ WebkitLineClamp: lines }}>
                      {item.synopsis}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="mt-auto flex flex-none gap-1.5">
              <Small ref={wantButton} icon={BookmarkPlus} primary onClick={() => reply(item, { kind: 'planned' })}>
                {t('status.Planning', { context: item.media_type })}
              </Small>
              {item.released && (
                <Small ref={seenButton} icon={Check} onClick={ask}>
                  {t(game ? 'discover.seenGame' : 'discover.seen')}
                </Small>
              )}
              <Small icon={Clock} onClick={() => reply(item, { kind: 'later' })}>
                {t('discover.later')}
              </Small>
              <Small icon={Ban} onClick={() => reply(item, { kind: 'never' })}>
                {t('discover.never')}
              </Small>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

type SmallProps = { ref?: Ref<HTMLButtonElement>; icon: LucideIcon; primary?: boolean; onClick: () => void; children: string }

function Small({ ref, icon: Icon, primary, onClick, children }: SmallProps) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-center text-[11px] leading-[13px] font-semibold ${primary ? 'bg-(--ink) text-(--paper) hover:opacity-90' : 'bg-current/15 hover:bg-current/25'}`}
    >
      <Icon size={17} aria-hidden="true" className="flex-none" />
      {children}
    </button>
  )
}
