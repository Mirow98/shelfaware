import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { yamtrackUrl } from '../app/yamtrack'

/** Os tipos que já têm página no app novo. */
const HAS_PAGE = ['movie', 'tv', 'anime', 'game']

type Props = {
  item: { media_type: string; source: string; media_id: string; title: string; yamtrack_url?: string }
  className?: string
  /** O nome do link, quando não for o do título. */
  label?: string
  children: ReactNode
}

/** Leva à página do título; das mídias sem página, à do Yamtrack. */
export function CoverLink({ item, className, label = item.title, children }: Props) {
  if (!HAS_PAGE.includes(item.media_type)) {
    return (
      <a href={yamtrackUrl(item.yamtrack_url ?? '')} aria-label={label} className={className}>
        {children}
      </a>
    )
  }
  return (
    <Link
      to="/titulo/$media/$source/$id"
      params={{ media: item.media_type, source: item.source, id: item.media_id }}
      aria-label={label}
      className={className}
    >
      {children}
    </Link>
  )
}
