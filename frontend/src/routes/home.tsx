import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useHomeLayout, useLayoutChanges } from '../app/home'
import { CustomizePanel } from '../components/home/CustomizePanel'
import { HomeSections } from '../components/home/HomeSections'
import { Notice } from '../components/states'

const BUTTON = 'flex h-11 items-center rounded-lg bg-ink px-5 font-bold text-sidebar'

export function Home() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { customize } = useSearch({ strict: false })
  const layout = useHomeLayout()
  const { save, restore } = useLayoutChanges()

  const panel = (open: boolean) =>
    void navigate({ to: '/', search: open ? { customize: true } : {}, replace: !open, resetScroll: false })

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

  if (layout.data.media_types.length === 0 && !layout.data.songs) {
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

  return (
    <>
      {layout.data.sections.length === 0 && (
        <div className="px-3 py-4 md:px-7">
          <Notice message={t('home.noSections')}>
            <button type="button" onClick={() => panel(true)} className={BUTTON}>
              {t('home.addSection')}
            </button>
          </Notice>
        </div>
      )}
      <HomeSections layout={layout.data} onChange={save} />
      <CustomizePanel
        open={!!customize}
        onClose={() => panel(false)}
        layout={layout.data}
        onChange={save}
        onRestore={restore}
      />
    </>
  )
}
