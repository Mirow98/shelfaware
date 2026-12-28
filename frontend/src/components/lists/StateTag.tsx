import { Check, Clock, Flag, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Pace, PaceState } from './pace'

const GOOD = 'bg-[#1f3a33] text-[#5fd39a]'
const PLAIN = 'bg-board text-soft'

const LOOK: Record<PaceState, [LucideIcon, string]> = {
  full: [Check, GOOD],
  ahead: [Check, GOOD],
  onPace: [Check, 'bg-[#28365a] text-[#9dbbff]'],
  behind: [Clock, 'bg-[#443722] text-[#f7c46c]'],
  over: [Flag, PLAIN],
  soon: [Clock, PLAIN],
  waiting: [Check, GOOD],
  premiere: [Clock, PLAIN],
  empty: [Clock, PLAIN],
}

/** Como a meta está: o desenho e a palavra, nunca só a cor. */
export function StateTag({ pace }: { pace: Pace }) {
  const { t } = useTranslation()
  const [Icon, colors] = LOOK[pace.state]
  return (
    <span className={`inline-flex flex-none items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap ${colors}`}>
      <Icon size={14} aria-hidden="true" />
      {t(`lists.state.${pace.state}`, { count: pace.state === 'waiting' ? pace.within : pace.startsIn })}
    </span>
  )
}
