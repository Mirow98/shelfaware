// "Separar deste anime", "Juntar a outro anime" e "Voltar ao grupo original".
import { useQuery } from '@tanstack/react-query'
import { Combine, Search, Split, Undo2 } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../api/client'
import { useAnimeMoves } from '../../app/animeGroup'
import { unwrap } from '../../app/session'
import { face, type Title } from '../title'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'

const ROW = 'flex min-h-11 flex-none items-center gap-3 rounded-lg bg-control px-4 py-2 text-left text-sm font-semibold hover:bg-selected'

type Props = {
  title: Title
  /** Há outras entradas junto desta, na biblioteca ou fora. */
  grouped: boolean
  moved: boolean
  /** O que já está junto, para não aparecer na lista do "Juntar". */
  isOwn: (other: Title) => boolean
  /** Depois de escolhida uma ação. */
  onDone?: () => void
  className?: string
}

export function AnimeMoves({ title, grouped, moved, isOwn, onDone, className = ROW }: Props) {
  const { t } = useTranslation()
  const moves = useAnimeMoves()
  const [joining, setJoining] = useState(false)
  const done = (act: () => Promise<unknown>) => {
    void act()
    onDone?.()
  }

  return (
    <>
      {grouped && (
        <button type="button" onClick={() => done(() => moves.separate(title))} className={className}>
          <Split size={18} aria-hidden="true" className="flex-none" />
          {t('anime.separate')}
        </button>
      )}
      <DialogRoot open={joining} onOpenChange={setJoining}>
        <DialogTrigger className={className}>
          <Combine size={18} aria-hidden="true" className="flex-none" />
          {t('anime.join')}
        </DialogTrigger>
        <DialogPanel title={t('anime.join')} description={t('anime.joinHint', { title: title.title })} closeLabel={t('common.close')}>
          <JoinList
            isOwn={isOwn}
            onPick={(other) => {
              setJoining(false)
              done(() => moves.join(title, { id: other.id, title: face(other).title }))
            }}
          />
        </DialogPanel>
      </DialogRoot>
      {moved && (
        <button type="button" onClick={() => done(() => moves.restore(title))} className={className}>
          <Undo2 size={18} aria-hidden="true" className="flex-none" />
          {t('anime.restore')}
        </button>
      )}
    </>
  )
}

/** Os animes da biblioteca, um por card. */
function JoinList({ isOwn, onPick }: { isOwn: (other: Title) => boolean; onPick: (other: Title) => void }) {
  const { t } = useTranslation()
  const [q, setQ] = useState('')
  const field = useId()
  const found = useQuery({
    queryKey: ['library', 'join', q],
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/library/', { params: { query: { media: 'anime', q, sort: 'title', limit: 60 } } })),
    placeholderData: (before) => before,
  })
  const others = found.data?.results.filter((other) => other.source === 'mal' && !isOwn(other)) ?? []

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <label htmlFor={field} className="sr-only">
        {t('anime.search')}
      </label>
      <div className="flex items-center gap-2 rounded-lg bg-sidebar px-3">
        <Search size={17} aria-hidden="true" className="flex-none text-quiet" />
        <input
          id={field}
          type="search"
          value={q}
          placeholder={t('anime.search')}
          onChange={(event) => setQ(event.target.value)}
          className="h-11 min-w-0 flex-1 bg-transparent text-sm"
        />
      </div>
      {found.data && others.length === 0 && <p className="text-sm text-quiet">{t('anime.none')}</p>}
      <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
        {others.map((other) => (
          <li key={other.id} className="flex flex-col">
            <button type="button" onClick={() => onPick(other)} className={ROW}>
              <Combine size={16} aria-hidden="true" className="flex-none" />
              {face(other).title}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
