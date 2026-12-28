// O quadro de uma meta: quanto está feito, o que falta por dia e, depois do
// prazo, o que ficou.
import { useTranslation } from 'react-i18next'
import type { ListDetail } from '../../app/lists'
import { formatMinutes } from '../../app/record'
import { listColor } from './media'
import { paceOf } from './pace'
import { GoalBar, Wood } from './shelf'
import { StateTag } from './StateTag'
import { dayText, periodText, rateText } from './text'

type Props = { list: ListDetail; onRepeat: () => void; onExtend: () => void }

type Fact = { name: string; value: string; more?: string }

export function GoalPanel({ list, onRepeat, onExtend }: Props) {
  const { t, i18n } = useTranslation()
  const goal = list.goal!
  const { today, done, closed, waiting } = list
  const pace = paceOf({ ...list, goal }, today)
  const total = pace.counted
  const date = (day: string) => dayText(day, today, i18n.language)
  const time = list.minutes_left ? t('lists.inTotal', { time: formatMinutes(list.minutes_left, t) }) : ''
  const unknown = list.without_time ? t('lists.unknownTime', { count: list.without_time }) : ''

  const facts: Fact[] = closed
    ? [
        { name: t('lists.period'), value: t('lists.range', { from: date(goal.start), to: date(goal.end) }) },
        {
          name: t('lists.doneShare'),
          value: `${total ? Math.round((done / total) * 100) : 0}%`,
          more: t('lists.titles', { count: done }),
        },
        { name: t('lists.leftOutTitle'), value: t('lists.titles', { count: pace.left }), more: time },
      ]
    : [
        { name: t('lists.missing'), value: t('lists.titles', { count: pace.left }), more: [time, unknown].filter(Boolean).join(', ') },
        {
          name: t('lists.getThere'),
          value: pace.need ? rateText(pace.need, t) : t('lists.nothingLeft'),
          more: pace.minutesPerDay ? t('lists.aboutPerDay', { time: formatMinutes(pace.minutesPerDay, t) }) : '',
        },
        {
          name: t('lists.atThisPace'),
          value: pace.end ? date(pace.end) : t(pace.left ? 'lists.noEstimate' : 'lists.nothingLeft'),
          more: !pace.end
            ? pace.left
              ? t('lists.firstDone')
              : ''
            
            : pace.spare > 0
              ? t('lists.early', { count: pace.spare })
              : pace.spare < 0
                ? t('lists.late', { count: -pace.spare })
                : t('lists.onDeadline'),
        },
      ]

  return (
    <section aria-label={t('lists.goalPanel')} className="overflow-hidden rounded-xl bg-panel">
      <div className="flex flex-col gap-4 px-5 pt-5 pb-4">
        <div className="flex flex-wrap items-end gap-x-3.5 gap-y-2.5">
          <strong className="text-[44px] leading-none font-extrabold [font-stretch:88%]">{t('lists.done', { done, total })}</strong>
          <span className="flex-[1_1_13rem] text-soft">
            {closed ? t('lists.doneInTime') : periodText(goal, closed, pace, today, i18n.language, t)}
            {waiting > 0 && <span className="block text-sm">{t('lists.waiting', { count: waiting })}</span>}
          </span>
          <StateTag pace={pace} />
        </div>
        <dl className="grid gap-x-7 gap-y-3 md:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.name}>
              <dt className="text-sm text-quiet">{fact.name}</dt>
              <dd>
                <span className="block text-lg leading-snug font-bold">{fact.value}</span>
                {fact.more && <span className="block text-sm text-soft">{fact.more}</span>}
              </dd>
            </div>
          ))}
        </dl>
        {closed && list.total > done && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onRepeat} className="min-h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
              {t('lists.repeat', { count: list.total - done })}
            </button>
            <button type="button" onClick={onExtend} className="h-11 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected">
              {t('lists.extend')}
            </button>
          </div>
        )}
        <p className="text-sm text-quiet">
          {goal.count_before ? t('lists.ruleAny') : t('lists.ruleFresh', { date: date(goal.start) })}
        </p>
      </div>
      <Wood className="h-6.5 pt-2.5 md:px-5">
        <GoalBar ratio={pace.ratio} gone={pace.gone} color={listColor(list.media_types)} label={t('lists.barLabel', { done, total })} />
      </Wood>
      {pace.gone !== null && <p className="px-5 pt-1.5 pb-2.5 text-[13px] text-quiet">{t('lists.todayMark')}</p>}
    </section>
  )
}
