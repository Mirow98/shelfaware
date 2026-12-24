import { useTranslation } from 'react-i18next'
import type { NoticeAction } from './notify'

type Write = (score: number | null, message: string, action?: NoticeAction) => void

/** Dá ou tira a nota na hora, com "Desfazer" no aviso. */
export function useScore(current: number | null, write: Write) {
  const { t } = useTranslation()
  const said = (score: number | null) => t(score === null ? 'card.scoreRemoved' : 'card.scoreSaved')
  return (score: number | null) =>
    write(score, said(score), { label: t('common.undo'), run: () => write(current, said(current)) })
}
