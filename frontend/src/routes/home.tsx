import { Link } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { useHomeLayout } from '../app/home'
import { ContinueSection } from '../components/home/ContinueSection'
import { ReleasesSection } from '../components/home/ReleasesSection'
import { Notice } from '../components/states'

const BUTTON = 'flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar'

// Cada seção pede os próprios dados: uma lenta ou quebrada não segura as outras.
const SECTIONS: Record<string, ComponentType<{ types: string[] }>> = {
  continue: ContinueSection,
  releases: ReleasesSection,
}

export function Home() {
  const { t } = useTranslation()
  const layout = useHomeLayout()

  if (!layout.data) {
    if (!layout.isError) return null
    return (
      <div className="px-3 py-4 md:px-7">
        <Notice role="alert" message={t('home.error')}>
          <button type="button" onClick={() => void layout.refetch()} className={BUTTON}>
            {t('common.retry')}
          </button>
        </Notice>
      </div>
    )
  }

  const { sections, media_types: types } = layout.data
  if (types.length === 0) {
    return (
      <div className="px-3 py-4 md:px-7">
        <Notice message={t('home.emptyLibrary')}>
          <Link to="/biblioteca" search={{ online: true, focus: true }} className={BUTTON}>
            {t('online.search')}
          </Link>
        </Notice>
      </div>
    )
  }

  return sections.map((id) => {
    const Section = SECTIONS[id]
    return Section && <Section key={id} types={types} />
  })
}
