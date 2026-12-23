import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWatchAgain } from '../../app/recording'
import type { Title } from '../title'
import { WhenDialog } from './WhenDialog'

const AGAIN = ['movie', 'anime', 'game']

/** "Registrar que revi" ou "Jogar de novo", num título concluído. */
export function Again({ title, time }: { title: Title; time: boolean }) {
  const { t } = useTranslation()
  const again = useWatchAgain()
  const [asking, setAsking] = useState(false)
  if (title.status !== 'Completed' || !AGAIN.includes(title.media_type)) return null

  const game = title.media_type === 'game'

  return (
    <>
      <button
        type="button"
        aria-disabled={again.isPending}
        aria-busy={again.isPending}
        onClick={() => !again.isPending && setAsking(true)}
        // O jogo concluído ainda tem o registro de horas como ação principal.
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-lg px-4 py-2 font-bold aria-disabled:opacity-60 ${title.quick_action ? 'bg-white/10 hover:bg-white/15' : 'bg-ink text-sidebar'}`}
      >
        <RotateCcw size={18} aria-hidden="true" />
        {again.isPending ? t('card.saving') : t(game ? 'again.play' : 'again.watch')}
      </button>
      {asking && (
        <WhenDialog
          title={title}
          question={t(game ? 'again.whenPlayed' : 'again.when')}
          time={time}
          onConfirm={(date) => again.mutate({ title, date })}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}
