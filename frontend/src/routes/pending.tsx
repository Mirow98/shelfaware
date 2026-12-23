import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useMedia } from '../app/media'
import type { Section } from '../app/sections'
import { useMe } from '../app/session'
import { yamtrackUrl } from '../app/yamtrack'

/** Seção que ainda não tem tela nova. */
export function Pending({ section }: { section: Section }) {
  const { t } = useTranslation()
  const me = useMe()
  const { media } = useMedia()

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-20 text-center">
      <section.icon size={32} aria-hidden="true" className="text-quiet" />
      <p className="text-xl font-bold">{t('pending.title')}</p>
      <p className="text-soft">{t(section.yamtrack ? 'pending.hint' : 'pending.noYet')}</p>
      {section.yamtrack && (
        <a
          href={yamtrackUrl(section.yamtrack(me, media))}
          className="mt-3 flex h-11 items-center gap-2 rounded-lg bg-ink px-5 font-bold text-sidebar"
        >
          <ExternalLink size={18} aria-hidden="true" />
          {t('common.openInYamtrack')}
        </a>
      )}
    </div>
  )
}
