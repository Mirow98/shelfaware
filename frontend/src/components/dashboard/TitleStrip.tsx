import { useTranslation } from 'react-i18next'
import type { ScoredTitle } from '../../app/dashboard'
import { MiniCover } from '../calendar/MiniCover'
import { CoverLink } from '../CoverLink'
import { formatScore } from '../title'

/** Capas com a nota, numa prateleira que rola de lado. */
export function TitleStrip({ titles, label, small }: { titles: ScoredTitle[]; label: string; small?: boolean }) {
  const { t, i18n } = useTranslation()
  return (
    <div className="overflow-x-auto">
      <ul aria-label={label} className="flex w-max min-w-full">
        {titles.map((title) => {
          const score = formatScore(title.score, i18n.language)
          return (
            <li key={title.id} className={`flex-none ${small ? 'w-24' : 'w-[134px]'}`}>
              <CoverLink item={title} label={t('dashboard.scored', { title: title.title, score })} className="block px-[11px]">
                <MiniCover title={title} className="w-full rounded-b-none" />
              </CoverLink>
              <div aria-hidden="true" className="h-[7px] bg-board" />
              <p className="mx-[11px] mt-2 text-sm font-bold">★ {score}</p>
              <p className="mx-[11px] mb-1 line-clamp-2 text-[13px] leading-[17px] text-soft">{title.title}</p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
