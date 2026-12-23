import type { Candidate } from '../../app/sync'
import { coverSources } from '../cover'
import { named } from './shared'

/** Capa pequena, só de enfeite: o nome está sempre escrito ao lado. */
export function Thumb({ image }: { image: string | null }) {
  if (!image) return <div aria-hidden="true" className="h-18 w-12 flex-none rounded bg-control" />
  return <img {...coverSources(image)} alt="" loading="lazy" className="h-18 w-12 flex-none rounded object-cover" />
}

/** Um título do catálogo: nome, ano e, quando é outro, o nome original. */
export function Found({ result }: { result: Candidate }) {
  return (
    <span className="min-w-0 flex-1 break-words">
      <span className="block text-sm font-semibold">{named(result.title, result.year)}</span>
      {result.original_title && result.original_title !== result.title && (
        <span className="block text-xs text-quiet">{result.original_title}</span>
      )}
    </span>
  )
}
