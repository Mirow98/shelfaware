import { User } from 'lucide-react'
import type { TitleInfo } from '../../app/titleData'

export function Cast({ cast }: { cast: TitleInfo['cast'] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
      {cast.map((person, index) => (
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
            <span className="block text-sm font-semibold break-words">{person.name}</span>
            <span className="block text-sm break-words text-quiet">{person.character}</span>
          </p>
        </li>
      ))}
    </ul>
  )
}
