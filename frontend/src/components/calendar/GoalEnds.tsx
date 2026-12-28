import { Link } from '@tanstack/react-router'
import { Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CalendarDay } from '../../app/calendar'

/** As metas que terminam num dia, cada uma levando à sua lista. */
export function GoalEnds({ goals }: { goals: CalendarDay['goals'] }) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-col gap-2">
      {goals.map((goal) => (
        <li key={goal.id}>
          <Link to="/listas/$id" params={{ id: String(goal.id) }} className="flex min-h-11 flex-col justify-center rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-sidebar">
            <span className="flex items-center gap-1.5">
              <Flag size={14} aria-hidden="true" />
              {t('calendar.goalEnd')}
            </span>
            <span className="break-words">{goal.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
