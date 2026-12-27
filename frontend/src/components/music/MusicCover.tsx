import { Music } from 'lucide-react'
import { useState } from 'react'
import { coverSources } from '../cover'

type Props = {
  image: string | null
  title: string
  /** Na página, onde a capa é grande. */
  large?: boolean
  /** Pequena demais para escrever o nome na capa desenhada. */
  small?: boolean
  className?: string
}

/** A capa de um álbum, sempre quadrada e inteira, com ou sem imagem. */
export function MusicCover({ image, title, large, small, className = '' }: Props) {
  // Guarda o endereço que falhou: nem todo álbum tem capa no arquivo.
  const [failed, setFailed] = useState<string | null>(null)
  const shown = image !== failed ? image : null

  return (
    <div className={`aspect-square w-full overflow-hidden bg-panel ${className}`}>
      {shown ? (
        <img
          {...coverSources(shown, large)}
          alt=""
          loading={large ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(shown)}
          className="size-full object-cover"
        />
      ) : (
        <div
          data-testid="drawn-cover"
          aria-hidden="true"
          className={`flex size-full flex-col justify-between gap-1 ${small ? 'items-center justify-center' : 'p-3'}`}
          style={{ background: 'color-mix(in srgb, var(--color-music) 26%, var(--color-sidebar))' }}
        >
          {!small && (
            <span className="line-clamp-3 text-2xl leading-7 font-extrabold break-words [font-stretch:68%]">{title}</span>
          )}
          <Music size={small ? 18 : 22} className="flex-none" />
        </div>
      )}
    </div>
  )
}
