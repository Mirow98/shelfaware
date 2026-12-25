// "Para você": estantes de sugestões, cada uma com o seu motivo.
import { Ban, Bookmark, BookmarkPlus, Clock, Ellipsis, Heart, History, Shuffle, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { keyOf, type Answers, type Shelf, type Suggestion } from '../../app/discover'
import { BASES, type Base } from '../../routes/discover-search'
import { CoverLink } from '../CoverLink'
import { MediaIcon } from '../icons'
import { Poster } from '../Poster'
import { Chip } from '../ui/chip'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu'
import { SlideRow } from '../ui/SlideRow'
import { agoText, durationText, reasonParts } from './text'
import { useReplyWithNotice } from './useReplyWithNotice'

const BASE_ICONS = { mixed: Sparkles, recent: History, favorite: Heart, variety: Shuffle, queue: Bookmark }

export function BasePicker({ picked, onPick }: { picked: Base; onPick: (base: Base) => void }) {
  const { t } = useTranslation()
  return (
    <div role="group" aria-label={t('discover.baseGroup')} className="flex min-w-0 gap-1.5 overflow-x-auto p-1 md:flex-wrap">
      {BASES.map((base) => {
        const Icon = BASE_ICONS[base]
        return (
          <Chip key={base} on={picked === base} onClick={() => onPick(base)}>
            <Icon size={16} aria-hidden="true" />
            {t(`discover.base.${base}`)}
          </Chip>
        )
      })}
    </div>
  )
}

export function Shelves({ shelves, answers }: { shelves: Shelf[]; answers: Answers }) {
  const { t } = useTranslation()
  const reply = useReplyWithNotice(answers)

  const visible = shelves.flatMap((shelf) => {
    // Na fila o título já está: só "Nunca sugerir" o tira de lá.
    const gone = (card: Suggestion) => {
      const kind = answers.replies.get(keyOf(card))
      return shelf.base === 'queue' ? kind === 'never' || kind === 'later' : kind !== undefined
    }
    const cards = shelf.cards.filter((card) => !gone(card))
    return cards.length ? [{ ...shelf, cards }] : []
  })

  if (!visible.length) return <p className="py-8 text-[15px] text-soft">{t('discover.noShelves')}</p>

  return visible.map((shelf) => (
    <ShelfRow
      key={`${shelf.base}-${shelf.reason.kind}-${shelf.reason.title ?? shelf.reason.genre ?? ''}-${shelf.reason.media_type ?? ''}`}
      shelf={shelf}
      reply={reply}
    />
  ))
}

type Send = ReturnType<typeof useReplyWithNotice>

function ShelfRow({ shelf, reply }: { shelf: Shelf; reply: Send }) {
  const { t, i18n } = useTranslation()
  const [before, strong, after] = reasonParts(shelf.reason, t, i18n.language)

  return (
    <div className="min-w-0">
      <SlideRow
        heading={
          <h3 className="text-sm leading-5 text-soft md:text-base md:leading-[22px]">
            {before}
            <strong className="font-bold text-ink">{strong}</strong>
            {after}
          </h3>
        }
      >
        <ul aria-label={before + strong + after} className="flex w-max min-w-full pb-1">
          {shelf.cards.map((card) => (
            <li key={keyOf(card)} className="w-[122px] flex-none md:w-[150px]">
              <SuggestionCard card={card} queued={shelf.base === 'queue'} old={shelf.reason.kind === 'queue_old'} reply={reply} />
            </li>
          ))}
        </ul>
      </SlideRow>
    </div>
  )
}

const ROUND = 'grid size-11 place-items-center rounded-full bg-black/75 text-ink hover:bg-black md:size-9'

export function SuggestionCard({ card, queued, old, reply }: { card: Suggestion; queued: boolean; old: boolean; reply: Send }) {
  const { t, i18n } = useTranslation()
  const game = card.media_type === 'game'
  const want = t(game ? 'discover.wantGame' : 'discover.want')
  const never = t(queued ? 'discover.neverQueued' : 'discover.never')
  const line = old && card.added_at
    ? t('discover.waiting', { when: agoText(card.added_at, i18n.language) })
    : queued
      ? durationText(card, t, true)
      : card.year
  const send = (kind: 'planned' | 'later' | 'never') => void reply(card, { kind })
  const later = t('discover.later')

  return (
    <article className="group relative min-w-0 pt-3">
      <div className="relative mx-[5px] md:mx-[9px]">
        <CoverLink item={card} className="block">
          <Poster title={card} />
        </CoverLink>
        {/* Com o mouse, os dois botões sobre a capa; no toque, o "⋯". */}
        <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-linear-to-t from-black/80 pt-8 pb-2 opacity-0 transition-opacity group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 [@media(hover:none)]:hidden">
          {!queued && (
            <button type="button" aria-label={`${want}: ${card.title}`} title={want} onClick={() => send('planned')} className={ROUND}>
              <BookmarkPlus size={18} aria-hidden="true" />
            </button>
          )}
          <button type="button" aria-label={`${later}: ${card.title}`} title={later} onClick={() => send('later')} className={ROUND}>
            <Clock size={17} aria-hidden="true" />
          </button>
          <button type="button" aria-label={`${never}: ${card.title}`} title={never} onClick={() => send('never')} className={ROUND}>
            <Ban size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="absolute right-1 bottom-1 hidden [@media(hover:none)]:block">
          <MenuRoot>
            <MenuTrigger aria-label={t('discover.actionsOf', { title: card.title })} className={ROUND}>
              <Ellipsis size={18} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent>
              {!queued && (
                <MenuItem onSelect={() => send('planned')}>
                  <BookmarkPlus size={18} aria-hidden="true" />
                  {want}
                </MenuItem>
              )}
              <MenuItem onSelect={() => send('later')}>
                <Clock size={18} aria-hidden="true" />
                {later}
              </MenuItem>
              <MenuItem onSelect={() => send('never')}>
                <Ban size={18} aria-hidden="true" />
                {never}
              </MenuItem>
            </MenuContent>
          </MenuRoot>
        </div>
      </div>
      <div aria-hidden="true" className="h-[7px] bg-board" />
      <div className="px-[5px] pt-2.5 md:px-[9px]">
        <p className="truncate text-sm leading-5 font-semibold" title={card.title}>
          {card.title}
        </p>
        <p className="mt-[3px] flex items-center gap-1.5 text-[13px] leading-[18px] text-quiet">
          <MediaIcon type={card.media_type} size={14} className="flex-none" />
          <span className="sr-only">{t(`mediaOne.${card.media_type}`)}</span>
          <span className="min-w-0 truncate">{line}</span>
        </p>
      </div>
    </article>
  )
}
