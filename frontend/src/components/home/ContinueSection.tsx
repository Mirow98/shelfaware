import { Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useContinuing } from '../../app/home'
import { Shelf } from '../shelf/Shelf'
import { useSectionMedia } from './useSectionMedia'

export function ContinueSection({ types }: { types: string[] }) {
  const { t } = useTranslation()
  const { media, menu, menuColumn } = useSectionMedia(types)
  const continuing = useContinuing(media)

  return (
    <Shelf
      label={t('home.continue')}
      icon={<Play size={20} aria-hidden="true" />}
      titles={continuing.data?.results}
      failed={continuing.isError}
      onRetry={() => void continuing.refetch()}
      menu={menu}
      menuColumn={menuColumn}
      emptyMessage={t('home.nothingToContinue')}
    />
  )
}
