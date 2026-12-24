import { Ellipsis, Heart, Star } from 'lucide-react'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useRefreshLibrary, useTitleChange } from '../../app/changes'
import { useNotify } from '../../app/notify'
import { useQuickAction } from '../../app/record'
import type { components } from '../../api/schema'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import type { Title } from '../title'
import { asksAmount, QUICK_ICONS } from './quick'
import { useAskWhen } from '../title/useAskWhen'
import { ScoreStepper } from './ScoreStepper'
import { TitlePanel } from './TitlePanel'

type Change = components['schemas']['PatchedTitleChange']

const ROUND = 'grid place-items-center rounded-full bg-black/75 text-ink hover:bg-black aria-disabled:opacity-60'
// Com mouse ou teclado são quatro botões sobre a capa: encolhem com ela.
const SMALL = `${ROUND} aspect-square max-w-9 min-w-0 flex-1`
const HOVER_ONLY = `${SMALL} [@media(hover:none)]:hidden`

/**
 * A barra sobre a capa e o painel do título. Com mouse ou teclado a barra
 * aparece sobre o card; no toque fica só o "⋯", sempre à vista.
 */
export function CardActions({ title }: { title: Title }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const change = useTitleChange()
  const quick = useQuickAction()
  const refresh = useRefreshLibrary()
  const [scoring, setScoring] = useState(false)
  const [open, setOpen] = useState(false)
  const [focusAmount, setFocusAmount] = useState(false)
  const star = useRef<HTMLButtonElement>(null)
  const isOpen = useRef(false)
  const changed = useRef(false)
  const busy = useRef(false)
  const { ask, dialog } = useAskWhen()
  const kind = title.quick_action
  const QuickIcon = kind && QUICK_ICONS[kind]

  const show = (next: boolean) => {
    isOpen.current = next
    setOpen(next)
    if (!next) {
      setFocusAmount(false)
      if (changed.current) refresh()
    }
    changed.current = false
  }

  const send = (amount?: number, date?: string | null) => {
    // A trava segura o segundo toque antes mesmo de a tela redesenhar.
    if (busy.current) return
    busy.current = true
    quick.mutate(
      { title, amount, date },
      {
        onSuccess: () => isOpen.current && show(false),
        onSettled: () => (busy.current = false),
      },
    )
  }

  /** Horas e páginas já vêm de um formulário; o resto pergunta a data. */
  const record = (amount?: number) => {
    if (!kind || asksAmount(kind)) return send(amount)
    ask({ heading: title.title, question: t('when.question'), run: (date) => send(undefined, date) })
  }

  /** Gravação feita na barra: a lista se refaz em seguida. */
  const save = (patch: Change) => change.mutate({ title, change: patch }, { onSuccess: refresh })

  /** Gravação feita no painel: a lista só se refaz quando ele fecha, senão um
      filtro ligado poderia sumir com o card e com o painel junto. */
  const saveFromPanel = (patch: Change, message?: string) => {
    changed.current = true
    change.mutate(
      { title, change: patch },
      {
        onSuccess: () => {
          if (message) notify(message)
          // Resposta que chegou depois de fechar.
          if (!isOpen.current) refresh()
        },
      },
    )
  }

  const closeScore = () => {
    flushSync(() => setScoring(false))
    star.current?.focus()
  }

  return (
    <DialogRoot open={open} onOpenChange={show}>
      <div
        className={`absolute inset-x-0 bottom-0 flex justify-end gap-0.5 p-1.5 [@media(hover:hover)]:px-0.5 [@media(hover:hover)]:justify-center [@media(hover:hover)]:bg-linear-to-t [@media(hover:hover)]:from-black/80 [@media(hover:hover)]:pt-8 [@media(hover:hover)]:pb-2.5 [@media(hover:hover)]:transition-opacity ${
          scoring
            ? ''
            : '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-has-[:focus-visible]:opacity-100'
        }`}
      >
        {scoring ? (
          <div
            role="group"
            aria-label={t('card.scoreOf', { title: title.title })}
            className="flex w-full min-w-0 justify-center gap-0.5"
            onKeyDown={(event) => event.key === 'Escape' && closeScore()}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setScoring(false)
            }}
          >
            <ScoreStepper
              value={title.score}
              button={SMALL}
              autoFocus
              onSave={(score) => {
                closeScore()
                save({ score })
              }}
            />
          </div>
        ) : (
          <>
            {kind && QuickIcon && (
              <button
                type="button"
                aria-label={t(`quick.of.${kind}`, { title: title.title })}
                title={t(`quick.label.${kind}`)}
                aria-disabled={quick.isPending}
                aria-busy={quick.isPending}
                onClick={() => {
                  if (!asksAmount(kind)) return record()
                  setFocusAmount(true)
                  show(true)
                }}
                className={HOVER_ONLY}
              >
                <QuickIcon size={18} aria-hidden="true" className={quick.isPending ? 'animate-pulse' : ''} />
              </button>
            )}
            <button
              ref={star}
              type="button"
              aria-label={t('card.scoreOf', { title: title.title })}
              title={t('card.giveScore')}
              onClick={() => setScoring(true)}
              className={HOVER_ONLY}
            >
              <Star size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-pressed={title.favorite}
              aria-label={t('card.favoriteOf', { title: title.title })}
              title={t('card.favorite')}
              onClick={() => save({ favorite: !title.favorite })}
              className={HOVER_ONLY}
            >
              <Heart size={18} aria-hidden="true" fill={title.favorite ? 'currentColor' : 'none'} />
            </button>
            <DialogTrigger
              aria-label={t('card.moreOf', { title: title.title })}
              title={t('card.more')}
              className={`${ROUND} size-11 [@media(hover:hover)]:aspect-square [@media(hover:hover)]:h-auto [@media(hover:hover)]:w-auto [@media(hover:hover)]:max-w-9 [@media(hover:hover)]:min-w-0 [@media(hover:hover)]:flex-1`}
            >
              <Ellipsis size={20} aria-hidden="true" />
            </DialogTrigger>
          </>
        )}
      </div>
      <DialogPanel title={title.title} description={t(`mediaOne.${title.media_type}`)} closeLabel={t('common.close')}>
        <TitlePanel
          title={title}
          saving={change.isPending && change.variables.change.status !== undefined}
          recording={quick.isPending}
          focusAmount={focusAmount}
          onRecord={record}
          onSave={saveFromPanel}
        />
      </DialogPanel>
      {dialog}
    </DialogRoot>
  )
}
