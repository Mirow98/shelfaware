import { ExternalLink, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TitleInfo } from '../../app/titleData'

type Props = { cast: TitleInfo['cast']; source: TitleInfo['cast_source']; media: string }

/** Num anime a foto é do personagem, então o nome dele vem primeiro e o de quem dubla, se houver, embaixo. */
export function Cast({ cast, source, media }: Props) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
        {cast.map((person, index) => {
          const lines = (media === 'anime' ? [person.character, person.name] : [person.name, person.character]).filter(Boolean)
          return (
            <li key={`${person.name}:${index}`} className="flex items-center gap-3 rounded-lg bg-panel p-2.5">
              {person.image ? (
                <img
                  src={person.image.replace('/t/p/w500/', '/t/p/w185/')}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="size-14 flex-none rounded-full object-cover"
                />
              ) : (
                <span className="grid size-14 flex-none place-items-center rounded-full bg-control">
                  <User size={22} aria-hidden="true" />
                </span>
              )}
              <p className="min-w-0">
                <span className="block text-sm font-semibold break-words">{lines[0]}</span>
                {lines[1] && <span className="block text-sm break-words text-quiet">{lines[1]}</span>}
              </p>
            </li>
          )
        })}
      </ul>
      {source?.url.startsWith('https://') && (
        <a
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="flex h-11 items-center gap-2 self-start text-sm text-quiet underline underline-offset-4 hover:text-ink"
        >
          <ExternalLink size={16} aria-hidden="true" />
          {t('title.castFrom', { name: source.name })}
        </a>
      )}
    </div>
  )
}
