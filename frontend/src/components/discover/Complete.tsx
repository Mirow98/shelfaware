// "Complete o que você começou": o que continua algo que a pessoa terminou ou
// de que gostou.
import { ArrowRight, Ban, BookmarkPlus, Check, Clock, Ellipsis } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { keyOf, type Answers, type Completion } from '../../app/discover'
import { CoverLink } from '../CoverLink'
import { Poster } from '../Poster'
import { formatScore } from '../title'
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu'
import { releaseText } from './text'
import { useReplyWithNotice } from './useReplyWithNotice'

export function Complete({ cards, answers }: { cards: Completion[]; answers: Answers }) {
  const { t } = useTranslation()
  const reply = useReplyWithNotice(answers)
  const heading = useId()
  const visible = cards.filter((card) => !answers.replies.has(keyOf(card)))

  return (
    <section aria-labelledby={heading} className="min-w-0">
      <h2 id={heading} className="text-xl leading-[26px] font-bold">
        {t('discover.complete')}
      </h2>
      {visible.length ? (
        <div className="mt-3.5 overflow-x-auto">
          <ul className="flex w-max min-w-full gap-4 pb-1">
            {visible.map((card) => (
              <li key={keyOf(card)} className="w-[322px] flex-none md:max-w-[460px] md:grow">
                <CompletionCard card={card} reply={reply} />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-3.5 text-[15px] text-soft">{t('discover.nothingToComplete')}</p>
      )}
    </section>
  )
}

function CompletionCard({ card, reply }: { card: Completion; reply: ReturnType<typeof useReplyWithNotice> }) {
  const { t, i18n } = useTranslation()
  const game = card.media_type === 'game'
  const why =
    card.why === 'score'
      ? t('discover.why.score', { score: formatScore(card.score ?? 0, i18n.language).replace(/[.,]0$/, '') })
      : card.why === 'favorite'
        ? t('discover.why.favorite')
        : t(game ? 'discover.why.played' : 'discover.why.watched')
  const coming =
    !card.released && card.release_date
      ? t(game ? 'discover.comingGame' : 'discover.coming', { date: releaseText(card.release_date, i18n.language) })
      : null

  return (
    <article className="flex h-full min-w-0 gap-3.5 rounded-xl bg-panel p-3.5">
      <div className="flex flex-none items-center gap-1">
        <div aria-hidden="true" className="relative w-[62px]">
          <div className="opacity-40">
            <Poster title={card.start} bare />
          </div>
          <span className="absolute top-1/2 left-1/2 grid size-[26px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink text-sidebar">
            <Check size={16} />
          </span>
        </div>
        <ArrowRight size={16} aria-hidden="true" className="flex-none text-quiet" />
        <CoverLink item={card} className="block w-[84px] overflow-hidden rounded">
          <Poster title={card} />
        </CoverLink>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-xs leading-4 text-quiet" title={t(`discover.relation.${card.relation}`, { title: card.start.title })}>
          {t(`discover.relation.${card.relation}`, { title: card.start.title })}
        </p>
        <h3 className="line-clamp-2 text-[15px] leading-5 font-bold" title={card.title}>
          {card.title}
        </h3>
        <p className="line-clamp-3 text-[13px] leading-[18px] text-soft">
          {why}
          {coming && <span className="block">{coming}</span>}
        </p>
        <div className="mt-auto flex items-center gap-1 pt-1">
          <button
            type="button"
            onClick={() => void reply(card, { kind: 'planned' })}
            className="flex h-11 min-w-0 items-center gap-2 rounded-full bg-control pr-4 pl-3.5 text-[13px] font-semibold hover:bg-selected md:h-9"
          >
            <BookmarkPlus size={16} aria-hidden="true" className="flex-none" />
            {t(game ? 'discover.wantGame' : 'discover.want')}
          </button>
          <MenuRoot>
            <MenuTrigger
              aria-label={t('discover.actionsOf', { title: card.title })}
              className="ml-auto grid size-11 flex-none place-items-center rounded-full hover:bg-control md:size-9"
            >
              <Ellipsis size={18} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => void reply(card, { kind: 'later' })}>
                <Clock size={18} aria-hidden="true" />
                {t('discover.later')}
              </MenuItem>
              <MenuItem onSelect={() => void reply(card, { kind: 'never' })}>
                <Ban size={18} aria-hidden="true" />
                {t('discover.never')}
              </MenuItem>
            </MenuContent>
          </MenuRoot>
        </div>
      </div>
    </article>
  )
}
