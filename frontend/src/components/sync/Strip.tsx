// O que espera o usuário: importações por conferir e itens por responder.
import { Link } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Batch } from '../../app/sync'
import { PRIMARY, SECONDARY } from './shared'

export const HISTORY_ID = 'sync-history'

export function Strip({ batches, items }: { batches: Batch[]; items: number }) {
  const { t } = useTranslation()
  const preview = batches.filter((batch) => batch.stage === 'preview')
  const doubtful = batches.find((batch) => batch.doubts > 0)
  if (!preview.length && !items) return null
  const parts = [
    preview.length && t('sync.strip.check', { count: preview.length }),
    items && t('sync.strip.items', { count: items }),
  ].filter(Boolean)

  return (
    <section aria-label={t('sync.strip.label')} className="flex flex-wrap items-center gap-3 rounded-lg bg-warn-bg p-3">
      <CircleAlert size={20} aria-hidden="true" className="flex-none text-warn" />
      <p className="min-w-40 flex-1 font-semibold">
        {parts.length === 2 ? t('sync.strip.both', { first: parts[0], second: parts[1] }) : parts[0]}
      </p>
      {preview.length > 0 && (
        <Link to="/sincronizacao" search={{ batch: preview[0].id }} className={`${PRIMARY} flex items-center`}>
          {t('sync.check')}
        </Link>
      )}
      {items > 0 && doubtful && (
        <Link to="/sincronizacao" search={{ review: doubtful.id }} className={`${PRIMARY} flex items-center`}>
          {t('sync.strip.review')}
        </Link>
      )}
      <button
        type="button"
        onClick={() => document.getElementById(HISTORY_ID)?.scrollIntoView?.({ behavior: 'smooth' })}
        className={SECONDARY}
      >
        {t('sync.strip.history')}
      </button>
    </section>
  )
}
