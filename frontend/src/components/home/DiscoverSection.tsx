// A seção "Descobrir" do Início: o destaque e uma estante de sugestões.
import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { keyOf, SUGGESTED, useAnswers, useDiscover, useDiscoverPage, type Discover, type Suggestion } from '../../app/discover'
import { useMedia } from '../../app/media'
import { FeaturedMini } from '../discover/FeaturedMini'
import { SuggestionCard } from '../discover/Shelves'
import { useFeaturedKey } from '../discover/useFeatured'
import { useReplyWithNotice } from '../discover/useReplyWithNotice'
import { SectionFrame, type SectionSize } from '../shelf/SectionFrame'
import { Notice } from '../states'
import { useSectionInfo } from './sectionInfo'
import { useSectionMedia } from './useSectionMedia'

const CARD = 280
const ROW_PHONE = 250
// A partir daqui o card e a estante ficam lado a lado.
const SIDE_BY_SIDE = 640
const SHELF_MOST = 20

const beside = (size: SectionSize) => !size.phone && size.sized >= SIDE_BY_SIDE
const sectionHeight = (size: SectionSize) => (beside(size) ? CARD : CARD + 12 + ROW_PHONE)

/** Uma de cada estante por vez, sem repetir; o que está no destaque fica de fora. */
function shelfCards(data: Discover): Suggestion[] {
  const rows = data.shelves.filter((shelf) => shelf.base !== 'queue').map((shelf) => shelf.cards)
  const found = new Map<string, Suggestion>()
  for (let at = 0; rows.some((cards) => at < cards.length); at++) {
    for (const cards of rows) if (cards[at]) found.set(keyOf(cards[at]), cards[at])
  }
  const featured = new Set(data.featured.map(keyOf))
  const others = [...found.values()].filter((card) => !featured.has(keyOf(card)))
  return (others.length ? others : [...found.values()]).slice(0, SHELF_MOST)
}

export function DiscoverSection({ types }: { types: string[] }) {
  const { t } = useTranslation()
  const { setMedia } = useMedia()
  const { media, menu, menuColumn } = useSectionMedia(types.filter((type) => (SUGGESTED as string[]).includes(type)))
  const { page, renew } = useDiscoverPage()
  const screen = useDiscover(media, 'mixed', page)
  const answers = useAnswers()
  const reply = useReplyWithNotice(answers)
  const featured = useFeaturedKey(media, page, screen.isPlaceholderData)
  const info = useSectionInfo()({ id: 'discover', name: null })
  const Icon = info.icon
  const data = screen.data

  if (!data && !screen.isError) return null
  const empty = data && (!data.supported || (!data.featured.length && !data.shelves.length))
  // Sem o que sugerir a seção não aparece; a mídia escolhida nela mesma, sim,
  // para dar como voltar.
  if (empty && !(menu && menu.value !== 'all')) return null

  const content = (size: SectionSize, height: number | undefined) => {
    if (!data) {
      return (
        <div className="grid" style={{ height }}>
          <Notice role="alert" message={t('discover.error')}>
            <button type="button" onClick={() => void screen.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
              {t('common.retry')}
            </button>
          </Notice>
        </div>
      )
    }
    if (empty) return <p className="py-4 text-[15px] text-soft">{t('discover.noShelves')}</p>
    const cards = shelfCards(data).filter((card) => !answers.replies.has(keyOf(card)))

    return (
      <div className={`flex min-w-0 gap-3 ${beside(size) ? 'items-start gap-4' : 'flex-col'}`}>
        <div className={beside(size) ? 'w-[320px] flex-none' : 'w-full max-w-[420px]'}>
          <FeaturedMini
            key={featured}
            items={data.featured}
            answers={answers}
            onRenew={data.renewable ? renew : undefined}
            renewing={screen.isPlaceholderData}
          />
        </div>
        {cards.length > 0 && (
          <div className="min-w-0 flex-1 overflow-x-auto">
            <ul aria-label={t('discover.suggestions')} className="flex w-max min-w-full pb-1">
              {cards.map((card) => (
                <li key={keyOf(card)} className="w-[122px] flex-none md:w-[150px]">
                  <SuggestionCard card={card} queued={false} old={false} reply={reply} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    )
  }

  return (
    <SectionFrame
      label={info.label}
      icon={<Icon size={20} aria-hidden="true" />}
      menu={menu}
      menuColumn={menuColumn}
      busy={screen.isPlaceholderData}
      height={sectionHeight}
      action={
        <Link
          to="/descobrir"
          onClick={() => setMedia(media)}
          className="flex h-10 flex-none items-center gap-1.5 rounded-lg pr-1 pl-2 text-sm font-semibold text-soft hover:bg-control md:pr-2.5 md:pl-3.5"
        >
          {t('discover.seeAll')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
    >
      {content}
    </SectionFrame>
  )
}
