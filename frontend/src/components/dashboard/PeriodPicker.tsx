import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Period } from '../../routes/dashboard-search'
import { Segment, Segmented } from '../calendar/Toolbar'
import { MenuContent, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from '../ui/menu'

type Props = {
  /** Os anos com registro, do mais novo ao mais antigo; o primeiro é o corrente. */
  years: number[]
  picked: Period | undefined
  onPick: (period: Period | undefined) => void
}

/** O ano corrente, o anterior, "Tudo" e os mais antigos num menu. */
export function PeriodPicker({ years, picked, onPick }: Props) {
  const { t } = useTranslation()
  // Um ano pedido no endereço sem registro desta mídia continua à vista.
  const listed =
    typeof picked === 'number' && !years.includes(picked) ? [...years, picked].sort((a, b) => b - a) : years
  const [current, ...past] = listed
  const previous = past.includes(current - 1) ? current - 1 : undefined
  const older = past.filter((year) => year !== previous)
  const value = picked ?? current
  const inMenu = typeof value === 'number' && older.includes(value) ? value : undefined

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label={t('dashboard.period')}>
        <Segment on={value === current} onClick={() => onPick(undefined)}>
          {current}
        </Segment>
        {previous && (
          <Segment on={value === previous} onClick={() => onPick(previous)}>
            {previous}
          </Segment>
        )}
        <Segment on={value === 'tudo'} onClick={() => onPick('tudo')}>
          {t('dashboard.everything')}
        </Segment>
      </Segmented>
      {older.length > 0 && (
        <MenuRoot>
          <MenuTrigger
            className={`flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ${inMenu ? 'bg-ink text-sidebar' : 'bg-control hover:bg-selected'}`}
          >
            {inMenu ?? t('dashboard.moreYears')}
            <ChevronDown size={15} aria-hidden="true" />
          </MenuTrigger>
          <MenuContent>
            <MenuRadioGroup value={String(value)} onValueChange={(year) => onPick(Number(year))}>
              {older.map((year) => (
                <MenuRadioItem key={year} value={String(year)}>
                  {year}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </MenuRoot>
      )}
    </div>
  )
}
