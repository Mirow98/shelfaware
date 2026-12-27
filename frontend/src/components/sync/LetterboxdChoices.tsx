// O que a prévia do Letterboxd pergunta antes de gravar (spec 0023).
import { useTranslation } from 'react-i18next'
import { useLetterboxdChoices, useLetterboxdChoose } from '../../app/sync'
import { CARD } from './shared'

const OPTION = 'flex min-h-11 items-center gap-3 text-sm'

export function LetterboxdChoices({ batch }: { batch: number }) {
  const { t, i18n } = useTranslation()
  const choices = useLetterboxdChoices(batch).data
  const choose = useLetterboxdChoose()
  if (!choices || (!choices.marked && !choices.ratings.length)) return null
  const score = (value: number) => value.toLocaleString(i18n.language)

  return (
    <div className={`${CARD} flex flex-col gap-3`}>
      {choices.marked > 0 && (
        <div>
          <p className="text-sm">{t('sync.letterboxd.marked', { count: choices.marked })}</p>
          <label className={`${OPTION} font-semibold`}>
            <input
              type="checkbox"
              checked={choices.fix_dates}
              disabled={choose.isPending}
              onChange={(event) => choose.mutate({ batch, fix_dates: event.target.checked })}
              className="size-5 flex-none"
            />
            {t('sync.letterboxd.fix')}
          </label>
        </div>
      )}
      {choices.ratings.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
            {t('sync.letterboxd.ratings', { total: choices.ratings.length })}
          </summary>
          <p className="text-sm text-quiet">{t('sync.letterboxd.ratingsHint')}</p>
          <ul className="flex flex-col divide-y divide-board">
            {choices.ratings.map((one) => (
              <li key={one.title} className="flex flex-wrap items-center gap-x-4 text-sm">
                <span className="min-w-0 flex-1 break-words">
                  {one.name} · {t('sync.letterboxd.here', { here: score(one.here) })}
                </span>
                <label className={OPTION}>
                  <input
                    type="checkbox"
                    checked={one.take}
                    disabled={choose.isPending}
                    aria-label={t('sync.letterboxd.thereOf', { title: one.name, there: score(one.there) })}
                    onChange={(event) => choose.mutate({ batch, title: one.title, take_rating: event.target.checked })}
                    className="size-5"
                  />
                  {t('sync.letterboxd.there', { there: score(one.there) })}
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
