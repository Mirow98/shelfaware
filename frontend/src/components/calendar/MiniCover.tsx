import { useState } from 'react'
import { coverSources } from '../cover'
import { MediaIcon } from '../icons'
import { coverColors } from '../media'
import type { CalendarTitle } from '../../app/calendar'

type Props = {
  title: Pick<CalendarTitle, 'media_type' | 'image' | 'colors'>
  /** Um lançamento ainda não visto: apagado, com contorno tracejado. */
  dashed?: boolean
  className?: string
}

/** A capa pequena das células e das listas. O nome vai no texto ao lado. */
export function MiniCover({ title, dashed, className = '' }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const image = title.image !== failed ? title.image : null

  return (
    <span
      data-unseen={dashed || undefined}
      className={`block aspect-2/3 overflow-hidden rounded bg-control ${dashed ? 'border-2 border-dashed border-soft' : ''} ${className}`}
    >
      {image ? (
        <img
          {...coverSources(image)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(image)}
          className={`size-full object-cover ${dashed ? 'opacity-55' : ''}`}
        />
      ) : (
        <span
          className={`grid size-full place-items-center ${dashed ? 'opacity-55' : ''}`}
          style={{ background: coverColors(title).background }}
        >
          <MediaIcon type={title.media_type} size={16} />
        </span>
      )}
    </span>
  )
}
