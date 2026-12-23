import { ChevronDown, Link2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useReleaseRefresh } from '../../app/calendar'
import { useMediaQuery } from '../../app/useMediaQuery'
import { SHOWS, type Show } from '../../routes/calendar-search'
import { MonthPicker } from '../home/MonthPicker'
import { MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuSeparator, MenuTrigger } from '../ui/menu'
import { FeedDialog } from './FeedDialog'

const PHONE = '(max-width: 767px)'
const ROUND = 'grid size-10 flex-none place-items-center rounded-full hover:bg-control disabled:opacity-40'
const LABELS = { all: 'calendar.shows.all', lancamentos: 'calendar.shows.releases', vi: 'calendar.shows.done' } as const

type Props = {
  month: string
  current: string
  view: 'diario' | undefined
  show: Show | undefined
  feedUrl: string
  onMonth: (month: string) => void
  onToday: () => void
  onShow: (show: Show | undefined) => void
  onView: (view: 'diario' | undefined) => void
}

export function Toolbar({ month, current, view, show, feedUrl, onMonth, onToday, onShow, onView }: Props) {
  const { t } = useTranslation()
  const phone = useMediaQuery(PHONE)
  const refresh = useReleaseRefresh()
  const [subscribing, setSubscribing] = useState(false)
  // Dá para planejar e conferir o que ainda vem.
  const latest = `${Number(current.slice(0, 4)) + 10}-12`

  const value = show ?? 'all'
  const choose = (next: string) => onShow(next === 'all' ? undefined : (next as Show))
  const options = ['all', ...SHOWS] as const

  const views = (
    <Segmented label={t('calendar.view')}>
      <Segment on={!view} onClick={() => onView(undefined)}>
        {t('calendar.views.month')}
      </Segment>
      <Segment on={view === 'diario'} onClick={() => onView('diario')}>
        {t('calendar.views.diary')}
      </Segment>
    </Segmented>
  )

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-2">
        <MonthPicker month={month} current={current} latest={latest} onPick={onMonth} />
        <button
          type="button"
          onClick={onToday}
          className="h-10 rounded-full bg-control px-4 text-sm font-semibold hover:bg-selected"
        >
          {t('calendar.today')}
        </button>
      </div>

      <div className={`flex flex-wrap items-center gap-2 ${phone ? 'w-full justify-between' : 'ml-auto justify-end'}`}>
        {phone ? (
          <>
            {views}
            <MenuRoot>
              <MenuTrigger
                aria-label={`${t('calendar.show')}: ${t(LABELS[value])}`}
                className="flex h-11 items-center gap-2 rounded-full bg-control px-4 text-sm font-semibold"
              >
                {t(LABELS[value])}
                <ChevronDown size={15} aria-hidden="true" />
              </MenuTrigger>
              <MenuContent>
                <MenuRadioGroup value={value} onValueChange={choose}>
                  {options.map((option) => (
                    <MenuRadioItem key={option} value={option}>
                      {t(LABELS[option])}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
                <MenuSeparator />
                <MenuItem disabled={refresh.isPending} onSelect={() => refresh.mutate()}>
                  <RefreshCw size={18} aria-hidden="true" />
                  {t('calendar.refresh')}
                </MenuItem>
                <MenuItem onSelect={() => setSubscribing(true)}>
                  <Link2 size={18} aria-hidden="true" />
                  {t('calendar.subscribe')}
                </MenuItem>
              </MenuContent>
            </MenuRoot>
          </>
        ) : (
          <>
            <Segmented label={t('calendar.show')}>
              {options.map((option) => (
                <Segment key={option} on={option === value} onClick={() => choose(option)}>
                  {t(LABELS[option])}
                </Segment>
              ))}
            </Segmented>
            {views}
            <button
              type="button"
              aria-label={t('calendar.refresh')}
              title={t('calendar.refresh')}
              disabled={refresh.isPending}
              onClick={() => refresh.mutate()}
              className={ROUND}
            >
              <RefreshCw size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t('calendar.subscribe')}
              title={t('calendar.subscribe')}
              onClick={() => setSubscribing(true)}
              className={ROUND}
            >
              <Link2 size={18} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <FeedDialog open={subscribing} onClose={() => setSubscribing(false)} url={feedUrl} />
    </div>
  )
}

export function Segmented({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full bg-control p-1">
      {children}
    </div>
  )
}

export function Segment({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="h-8 rounded-full px-3 text-sm font-semibold whitespace-nowrap hover:bg-selected aria-pressed:bg-ink aria-pressed:text-sidebar"
    >
      {children}
    </button>
  )
}
