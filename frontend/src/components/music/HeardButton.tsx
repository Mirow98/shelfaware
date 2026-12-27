import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTrackAction } from '../../app/music'

type Props = { song: { mbid: string; title: string }; heard: boolean }

/** O "ouvi" de uma música numa lista. Cada toque é uma vez ouvida: nunca desmarca. */
export function HeardButton({ song, heard }: Props) {
  const { t } = useTranslation()
  const action = useTrackAction(song)
  const label = t(heard ? 'music.heardAgainOf' : 'music.heardOf', { title: song.title })
  return (
    <button
      type="button"
      aria-label={label}
      title={t(heard ? 'music.heardAgain' : 'music.heardNow')}
      aria-disabled={action.isPending}
      onClick={action.hear}
      className="grid size-11 flex-none place-items-center rounded-full hover:bg-control aria-disabled:opacity-60"
    >
      <span
        className={`grid size-7 place-items-center rounded-full ${heard ? 'bg-ink text-sidebar' : 'text-quiet ring-2 ring-quiet ring-inset'}`}
      >
        <Check size={16} strokeWidth={heard ? 3 : 2} aria-hidden="true" />
      </span>
    </button>
  )
}
