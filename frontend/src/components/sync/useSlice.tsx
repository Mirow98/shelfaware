import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SECONDARY } from './shared'

/**
 * Listas de um histórico de anos têm centenas de itens: mostra um tanto por vez.
 */
export function useSlice<T>(items: T[], size: number) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(size)
  const more = items.length > shown && (
    <button type="button" onClick={() => setShown(shown + size)} className={`${SECONDARY} self-center`}>
      {t('sync.more')}
    </button>
  )
  return { visible: items.slice(0, shown), more }
}
