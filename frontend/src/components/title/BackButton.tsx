import { Link, useRouter } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const STYLE = 'flex h-11 min-w-11 items-center gap-1.5 rounded-full px-2 text-[15px] font-semibold hover:bg-black/25'

/** Volta para onde a pessoa estava; quem abriu o endereço direto vai à Biblioteca. */
export function BackButton({ labelled = true }: { labelled?: boolean }) {
  const { t } = useTranslation()
  const router = useRouter()
  const canGoBack = router.history.canGoBack()
  const label = t(canGoBack ? 'title.back' : 'nav.library')
  const content = (
    <>
      <ChevronLeft size={20} aria-hidden="true" />
      <span className={labelled ? '' : 'sr-only'}>{label}</span>
    </>
  )
  if (canGoBack) {
    return (
      <button type="button" onClick={() => router.history.back()} className={STYLE}>
        {content}
      </button>
    )
  }
  return (
    <Link to="/biblioteca" className={STYLE}>
      {content}
    </Link>
  )
}
