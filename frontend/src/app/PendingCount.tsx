import { useTranslation } from 'react-i18next'

/** O mesmo selo dos filtros; nada quando não há o que responder. */
export function PendingCount({ count, className = '' }: { count: number; className?: string }) {
  const { t } = useTranslation()
  if (!count) return null
  return (
    <span className={`grid h-6 min-w-6 flex-none place-items-center rounded-full bg-ink px-1.5 text-xs font-semibold text-sidebar ${className}`}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{t('nav.pending', { count })}</span>
    </span>
  )
}
