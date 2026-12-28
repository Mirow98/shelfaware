import { useState } from 'react'
import { Foil } from './card/Foil'
import { coverSources } from './cover'
import { MediaIcon } from './icons'
import { mediaColor } from './media'
import type { Title } from './title'

/** A capa de um título, sempre no mesmo tamanho, com ou sem imagem. */
type Props = {
  /** O tipo é livre: uma lista do Yamtrack guarda também temporadas e episódios. */
  title: Pick<Title, 'title' | 'image'> & { media_type: string; favorite?: boolean }
  /** Sem o ícone da capa desenhada, quando há um botão no lugar dele. */
  bare?: boolean
  /** Na página do título, onde a capa é grande. */
  large?: boolean
}

export function Poster({ title, bare, large }: Props) {
  // Guarda o endereço que falhou: se a capa mudar, tenta de novo.
  const [failed, setFailed] = useState<string | null>(null)
  const image = title.image !== failed ? title.image : null

  return (
    <div className="relative aspect-2/3 w-full overflow-hidden rounded-t bg-panel">
      {image ? (
        <img
          {...coverSources(image, large)}
          alt=""
          loading={large ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(image)}
          // Capa de jogo de tabuleiro é quadrada: aparece inteira, sem corte.
          className={`size-full ${title.media_type === 'boardgame' ? 'object-contain' : 'object-cover'}`}
        />
      ) : (
        <div
          data-testid="drawn-cover"
          aria-hidden="true"
          className="flex size-full flex-col justify-between gap-2 p-3"
          style={{ background: `color-mix(in srgb, ${mediaColor(title.media_type)} 32%, var(--color-sidebar))` }}
        >
          <span className="line-clamp-5 text-2xl leading-7 font-extrabold break-words [font-stretch:68%]">
            {title.title}
          </span>
          {!bare && <MediaIcon type={title.media_type} size={22} className="flex-none" />}
        </div>
      )}
      {title.favorite && <Foil />}
    </div>
  )
}
