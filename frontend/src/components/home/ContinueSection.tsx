import { Link } from '@tanstack/react-router'
import { ChevronRight, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useContinuing, type ContinueTitle } from '../../app/home'
import { useMedia } from '../../app/media'
import { Card } from '../Card'
import { Shelf } from '../shelf/Shelf'
import { continueLine } from './continueLine'
import { useSectionMedia } from './useSectionMedia'

export function ContinueSection({ types }: { types: string[] }) {
  const { t } = useTranslation()
  const { media, menu, menuColumn } = useSectionMedia(types)
  const { setMedia } = useMedia()
  const continuing = useContinuing(media)
  const shelf = continuing.data
  // Para filmes não há o que continuar: é a fila.
  const queue = media === 'movie'

  const card = (title: ContinueTitle) => {
    const { ratio } = title.next
    return (
      <Card
        title={title}
        line={continueLine(title, t)}
        progress={
          ratio === null ? null : { ratio, label: t('home.progress', { percent: Math.round(ratio * 100) }) }
        }
      />
    )
  }

  return (
    <Shelf
      label={t(queue ? 'home.queue' : 'home.continue')}
      icon={<Play size={20} aria-hidden="true" />}
      titles={shelf?.results}
      failed={continuing.isError}
      onRetry={() => void continuing.refetch()}
      menu={menu}
      menuColumn={menuColumn}
      emptyMessage={t(queue ? 'home.nothingQueued' : 'home.nothingToContinue')}
      renderCard={card}
      action={
        shelf && shelf.total > shelf.results.length ? (
          <Link
            to="/biblioteca"
            search={queue ? { status: ['Planning'], sort: 'added' } : { status: ['In progress', 'Paused'] }}
            // A Biblioteca segue a mídia do topo: leva junto a escolhida nesta estante.
            onClick={() => setMedia(media)}
            className="flex h-10 items-center gap-1.5 rounded-lg pr-2.5 pl-3.5 text-sm font-semibold text-soft hover:bg-control"
          >
            {t('home.seeAll', { count: shelf.total })}
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        ) : null
      }
    />
  )
}
