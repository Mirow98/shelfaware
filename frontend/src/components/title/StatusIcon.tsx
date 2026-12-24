import type { Status } from '../../routes/library-search'
import { STATUS_ICONS } from './statusIcons'

/** O desenho de um status, sempre ao lado do nome dele. */
export function StatusIcon({ status, size = 16, className = 'flex-none' }: { status: Status; size?: number; className?: string }) {
  const Icon = STATUS_ICONS[status]
  return <Icon size={size} aria-hidden="true" data-status={status} className={className} />
}
