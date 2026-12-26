// As conquistas de um jogo da Steam, como foram lidas por último (spec 0015).
import { Lock, Trophy } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import type { TitleData } from '../../app/titleData'

export type Found = NonNullable<TitleData['achievements']>
type One = Found['items'][number]

export function Achievements({ achievements, accent }: { achievements: Found; accent: string }) {
  const { t, i18n } = useTranslation()
  const { unlocked, total, items, updated_at } = achievements
  const portuguese = i18n.language === 'pt-BR'
  const nameOf = (one: One) => (portuguese ? one.name_pt : one.name_en)
  const percent = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  const rarest = items
    .filter((one) => one.unlocked && one.rarity != null)
    .sort((a, b) => a.rarity! - b.rarity!)[0]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-md flex-col gap-2">
        <h2 className="text-lg font-bold">{t('title.achievements.count', { unlocked, total })}</h2>
        <div className="h-2 overflow-hidden rounded-full bg-control" aria-hidden="true">
          <div className="h-full" style={{ width: `${(unlocked / total) * 100}%`, background: accent }} />
        </div>
        {rarest && (
          <p className="text-sm">
            {t('title.achievements.rarest', { name: nameOf(rarest), percent: percent.format(rarest.rarity!) })}
          </p>
        )}
        <p className="text-sm text-quiet">
          {t('title.achievements.asOf', { day: formatDay(updated_at, i18n.language) })}
        </p>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
        {items.map((one, index) => (
          <Item
            key={`${index} ${one.name_en}`}
            one={one}
            name={nameOf(one)}
            description={portuguese ? one.description_pt : one.description_en}
            rarity={one.rarity == null ? null : percent.format(one.rarity)}
          />
        ))}
      </ul>
    </div>
  )
}

type ItemProps = { one: One; name: string; description: string; rarity: string | null }

function Item({ one, name, description, rarity }: ItemProps) {
  const { t, i18n } = useTranslation()
  // A secreta não conquistada só conta o que é quando a pessoa pede.
  const [told, setTold] = useState(false)
  const secret = one.hidden && !one.unlocked
  const Fallback = one.unlocked ? Trophy : Lock

  return (
    <li className="flex items-start gap-3 rounded-lg bg-panel p-2.5">
      {one.icon ? (
        <img src={one.icon} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-14 flex-none rounded-md" />
      ) : (
        <span className="grid size-14 flex-none place-items-center rounded-md bg-control">
          <Fallback size={22} aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 text-sm">
        <p className="font-semibold break-words">{name}</p>
        {description && (!secret || told) && <p className="break-words text-soft">{description}</p>}
        {one.hidden && !description && <p className="text-soft">{t('title.achievements.secret')}</p>}
        {description && secret && !told && (
          <button type="button" onClick={() => setTold(true)} className="h-11 font-semibold underline">
            {t('title.achievements.reveal')}
          </button>
        )}
        <p className="text-quiet">
          {[
            one.unlocked
              ? one.unlocked_at
                ? t('title.achievements.on', { day: formatDay(one.unlocked_at, i18n.language) })
                : t('title.achievements.done')
              : t('title.achievements.locked'),
            rarity && t('title.achievements.rarity', { percent: rarity }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    </li>
  )
}
