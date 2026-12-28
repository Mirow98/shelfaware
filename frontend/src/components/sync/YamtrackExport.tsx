// A biblioteca num CSV: o arquivo é o do próprio Yamtrack.
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { yamtrackUrl } from '../../app/yamtrack'
import { PRIMARY } from './shared'

export function YamtrackExport() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-soft">{t('sync.csvExport.about')}</p>
      {/* O Yamtrack não põe no arquivo as marcas por episódio de anime. */}
      <p className="text-sm text-quiet">{t('sync.csvExport.anime')}</p>
      <a href={yamtrackUrl('/export/csv')} download className={`${PRIMARY} flex items-center gap-2 self-start`}>
        <Download size={16} aria-hidden="true" />
        {t('sync.csvExport.download')}
      </a>
    </div>
  )
}
