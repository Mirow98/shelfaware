import { BookImage, BookOpen, BookText, Dices, Film, Gamepad2, Music, Tv } from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'

export type IconProps = SVGProps<SVGSVGElement> & { size?: number | string }

// O lucide não tem um torii, usado para anime no mock.
export function Torii({ size = 24, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M3 5c6 1.5 12 1.5 18 0M5 11h14M7 6v15M17 6v15M12 6.2V11" />
    </svg>
  )
}

const BY_TYPE: Record<string, ComponentType<IconProps>> = {
  movie: Film,
  tv: Tv,
  anime: Torii,
  game: Gamepad2,
  book: BookOpen,
  manga: BookImage,
  comic: BookText,
  boardgame: Dices,
  music: Music,
  // Uma lista do Yamtrack também guarda temporadas e episódios.
  season: Tv,
  episode: Tv,
}

export function MediaIcon({ type, ...props }: IconProps & { type: string }) {
  const Icon = BY_TYPE[type] ?? BookOpen
  return <Icon aria-hidden="true" {...props} />
}
