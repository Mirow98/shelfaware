import { Link } from '@tanstack/react-router'
import { Calendar, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useReleases, type Releases } from '../../app/home'
import { CALENDAR } from '../../app/sections'
import { useDelayed } from '../../app/useDelayed'
import { Book } from '../shelf/Book'
import { SectionFrame, type SectionSize } from '../shelf/SectionFrame'
import { useRest } from '../shelf/useRest'
import { Notice } from '../states'
import { ReleaseCalendar } from './ReleaseCalendar'
import { ReleasePanel } from './ReleasePanel'
import { useSectionMedia } from './useSectionMedia'

// Alturas fixas: a seção não cresce nem encolhe com o que há nela.
// Cabe também o menu de mídia com seis opções, sem rolar.
const CALENDAR_HEIGHT = 300
const PANEL = 292
const PHONE_PANEL = 220
const PHONE_BOOKS = 160
const PLANK = 8
const GAP = 20
// A partir daqui o calendário e o painel ficam lado a lado.
const SIDE_BY_SIDE = 720

const BOOK_HEIGHTS = [1, 0.94, 1.04, 0.97, 0.91, 1.02]

const beside = (size: SectionSize) => !size.phone && size.sized >= SIDE_BY_SIDE

function sectionHeight(size: SectionSize): number {
  if (size.phone) return PHONE_PANEL + PHONE_BOOKS + PLANK + CALENDAR_HEIGHT + 2 * GAP
  return beside(size) ? CALENDAR_HEIGHT : PANEL + PLANK + CALENDAR_HEIGHT + GAP
}

export function ReleasesSection({ types }: { types: string[] }) {
  const { t } = useTranslation()
  const { media, menu, menuColumn } = useSectionMedia(types)
  const releases = useReleases(media)
  const data = releases.data
  const slow = useDelayed(!data && !releases.isError)

  const content = (size: SectionSize, height: number | undefined) => {
    let notice = null
    if (!data && releases.isError) {
      notice = (
        <Notice role="alert" message={t('releases.error')}>
          <button type="button" onClick={() => void releases.refetch()} className={BUTTON}>
            {t('common.retry')}
          </button>
        </Notice>
      )
    } else if (data && data.results.length === 0) {
      notice = (
        <Notice message={t('releases.nothing')}>
          <Link to={CALENDAR.path} className={BUTTON}>
            {t('releases.calendar')}
          </Link>
        </Notice>
      )
    }
    if (notice) {
      return (
        <div className="grid" style={{ height }}>
          {notice}
        </div>
      )
    }
    if (!data) {
      return slow ? (
        <div role="status" className="animate-pulse rounded-lg bg-panel" style={{ height }}>
          <span className="sr-only">{t('common.loading')}</span>
        </div>
      ) : null
    }
    return size.measured ? <Upcoming key={media} data={data} size={size} /> : null
  }

  return (
    <SectionFrame
      label={t('releases.title')}
      icon={<Calendar size={20} aria-hidden="true" />}
      menu={menu}
      menuColumn={menuColumn}
      busy={!data && !releases.isError}
      height={sectionHeight}
      action={
        <Link
          to={CALENDAR.path}
          aria-label={t('releases.calendar')}
          className="flex h-10 min-w-10 flex-none items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-soft hover:bg-control md:pr-2.5 md:pl-3.5"
        >
          {/* No celular só a seta: o nome da seção precisa do lugar. */}
          <span className="max-md:hidden">{t('releases.calendar')}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
    >
      {content}
    </SectionFrame>
  )
}

const BUTTON = 'flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar'

/** O calendário, o painel do lançamento escolhido e os livros de todos. */
function Upcoming({ data, size }: { data: Releases; size: SectionSize }) {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<number | null>(null)
  const rest = useRest(setChosen)
  const selected = data.results.find((release) => release.title.id === chosen) ?? data.results[0]
  const { phone } = size
  const side = beside(size)
  const panel = phone ? PHONE_PANEL : PANEL
  const books = phone ? PHONE_BOOKS : PANEL

  const choose = (id: number) => {
    rest.cancel()
    setChosen(id)
  }

  const calendar = (
    <div className={side ? 'w-[340px] flex-none' : 'w-full max-w-[430px]'}>
      <ReleaseCalendar data={data} selected={selected} onSelect={(release) => choose(release.title.id)} />
    </div>
  )

  // Os livros servem para escolher: com um lançamento só, repetiriam o painel.
  const shelf = data.results.length > 1 && (
    <ul aria-label={t('releases.title')} className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto px-1">
      {data.results.map((release, index) => (
        <li key={release.title.id} className="w-11 flex-none">
          <Book
            title={release.title}
            height={Math.round((books - 16) * BOOK_HEIGHTS[index % BOOK_HEIGHTS.length])}
            selected={release === selected}
            onOpen={() => choose(release.title.id)}
            onMove={(event) => rest.move(release.title.id, event)}
            onLeave={rest.cancel}
          />
        </li>
      ))}
    </ul>
  )

  const showcase = (
    <div className="min-w-0 flex-1">
      {phone ? (
        <>
          <ReleasePanel key={selected.title.id} release={selected} today={data.today} height={panel} />
          {shelf && (
            <div className="flex items-end" style={{ height: books }}>
              {shelf}
            </div>
          )}
        </>
      ) : (
        <div className="flex items-end gap-3" style={{ height: panel }}>
          <div className="w-[360px] max-w-[62%] flex-none">
            <ReleasePanel key={selected.title.id} release={selected} today={data.today} height={panel} />
          </div>
          {shelf}
        </div>
      )}
      <div className="rounded-b-sm bg-shelf-front" style={{ height: PLANK }} />
    </div>
  )

  return (
    <div className={side ? 'flex items-end' : 'flex flex-col'} style={{ gap: GAP }}>
      {/* Lado a lado o calendário vem antes; empilhados, o próximo lançamento. */}
      {side ? (
        <>
          {calendar}
          {showcase}
        </>
      ) : (
        <>
          {showcase}
          {calendar}
        </>
      )}
    </div>
  )
}
