import { Link } from '@tanstack/react-router'
import { Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLists } from '../../app/lists'
import { useMedia } from '../../app/media'
import { useDelayed } from '../../app/useDelayed'
import { GoalCard } from '../lists/cards'
import { ofMedia } from '../lists/media'
import { SectionFrame } from '../shelf/SectionFrame'
import { Notice } from '../states'

/** As metas em andamento, como na tela "Listas". */
export function GoalsSection() {
  const { t } = useTranslation()
  const { media } = useMedia()
  const lists = useLists()
  const slow = useDelayed(!lists.data && !lists.isError)
  const goals = lists.data?.results
    .filter((list) => list.goal && !list.closed && ofMedia(list, media))
    // Favoritas primeiro; depois a que acaba antes.
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.goal!.end.localeCompare(b.goal!.end))

  return (
    <SectionFrame
      label={t('home.goals')}
      icon={<Flag size={20} aria-hidden="true" />}
      busy={!lists.data && !lists.isError}
      height={() => 0}
      action={
        <Link to="/listas" className="flex h-10 flex-none items-center rounded-lg px-2 text-sm text-quiet underline underline-offset-4 hover:bg-control md:px-3">
          {t('home.allLists')}
        </Link>
      }
    >
      {() => {
        if (lists.isError && !lists.data) {
          return (
            <Notice role="alert" message={t('lists.loadFailed')}>
              <button type="button" onClick={() => void lists.refetch()} className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar">
                {t('common.retry')}
              </button>
            </Notice>
          )
        }
        if (!goals) return slow && <div role="status" className="h-60 animate-pulse rounded-xl bg-panel" />
        if (!goals.length) return <Notice message={t('home.noGoals')} />
        return (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-x-6 gap-y-7">
            {goals.map((list) => (
              <GoalCard key={list.id} list={list} today={lists.data!.today} />
            ))}
          </div>
        )
      }}
    </SectionFrame>
  )
}
