import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useWatchAgain } from '../../app/recording'
import type { Title } from '../title'

const AGAIN = ['movie', 'anime', 'game']

/** "Registrar que revi" ou "Jogar de novo", num título concluído. */
export function Again({ title }: { title: Title }) {
  const { t } = useTranslation()
  const again = useWatchAgain()
  if (title.status !== 'Completed' || !AGAIN.includes(title.media_type)) return null

  return (
    <button
      type="button"
      aria-disabled={again.isPending}
      aria-busy={again.isPending}
      onClick={() => !again.isPending && again.mutate({ title })}
      // O jogo concluído ainda tem o registro de horas como ação principal.
      className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-lg px-4 py-2 font-bold aria-disabled:opacity-60 ${title.quick_action ? 'bg-white/10 hover:bg-white/15' : 'bg-ink text-sidebar'}`}
    >
      <RotateCcw size={18} aria-hidden="true" />
      {again.isPending ? t('card.saving') : t(title.media_type === 'game' ? 'again.play' : 'again.watch')}
    </button>
  )
}
