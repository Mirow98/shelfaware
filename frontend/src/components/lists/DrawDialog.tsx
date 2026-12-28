// "Decidir por mim": um sorteio entre o que falta, com o tempo que se tem.
import { Dices } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ListDetail } from '../../app/lists'
import { formatMinutes } from '../../app/record'
import { CoverLink } from '../CoverLink'
import { Poster } from '../Poster'
import { Chip } from '../ui/chip'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { waits } from './media'
import { itemName } from './text'

const TIMES = [100, 120, 0]

export function DrawDialog({ list, onClose }: { list: ListDetail; onClose: () => void }) {
  const { t } = useTranslation()
  const [most, setMost] = useState(0)
  const [drawn, setDrawn] = useState(() => Math.random())
  const left = list.sections.flatMap((section) => section.items.filter((item) => !item.done && !waits(item, !!list.goal)).map((item) => ({ item, section: section.name })))
  // Com limite de tempo, o que não se sabe quanto dura fica de fora.
  const fit = left.filter(({ item }) => !most || (item.minutes_left !== null && item.minutes_left <= most))
  const hit = fit[Math.floor(drawn * fit.length)]

  const again = () => {
    if (fit.length < 2) return
    const now = fit.indexOf(hit)
    // Outro de verdade: anda de 1 a n-1 casas.
    const next = (now + 1 + Math.floor(Math.random() * (fit.length - 1))) % fit.length
    setDrawn((next + 0.5) / fit.length)
  }

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel wide title={t('lists.draw')} description={t('lists.drawing.about')} closeLabel={t('common.close')}>
        <div role="group" aria-label={t('lists.drawing.times')} className="flex flex-wrap gap-2">
          {TIMES.map((time) => (
            <Chip key={time} on={most === time} onClick={() => setMost(time)}>
              {time ? t('lists.rule.time', { time: formatMinutes(time, t) }) : t('lists.drawing.noLimit')}
            </Chip>
          ))}
        </div>
        <div aria-live="polite">
          {hit ? (
            <div className="flex items-end gap-5">
              <div className="w-32 flex-none md:w-42">
                <Poster title={{ ...hit.item, title: itemName(hit.item, t) }} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-2xl leading-tight font-bold break-words">{itemName(hit.item, t)}</h3>
                <p className="mt-1 text-quiet">
                  {[t(`mediaOne.${hit.item.media_type}`), hit.item.minutes_left ? formatMinutes(hit.item.minutes_left, t) : null]
                    .filter(Boolean)
                    .join(', ')}
                </p>
                <p className="mt-2.5 text-soft">
                  {t('lists.drawing.why', { count: fit.length })} {hit.section && t('lists.drawing.section', { name: hit.section })}
                </p>
              </div>
            </div>
          ) : (
            <p className="py-10 text-center text-quiet">{t('lists.drawing.none')}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {hit && (
            <CoverLink item={hit.item} label={t('lists.drawing.open')} className="flex h-11 items-center rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
              {t('lists.drawing.open')}
            </CoverLink>
          )}
          <button type="button" onClick={again} className="flex h-11 items-center gap-2 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected">
            <Dices size={16} aria-hidden="true" />
            {t('lists.drawing.again')}
          </button>
        </div>
      </DialogPanel>
    </DialogRoot>
  )
}
