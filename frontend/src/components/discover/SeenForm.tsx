// "Já vi": quando e que nota, no próprio card. A nota é o último passo.
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nowValue } from '../title/fields'

type Props = {
  game: boolean
  /** `date` nula é "sem data"; `score` nula, "sem nota". */
  onDone: (date: string | null, score: number | null) => void
  onCancel: () => void
}

const WHEN = ['none', 'today', 'other'] as const
const CHIP =
  'h-10 flex-none rounded-full bg-current/15 px-3 text-[13px] font-semibold whitespace-nowrap @2xl:h-9 aria-pressed:bg-(--ink) aria-pressed:text-(--paper)'
const NOTE = 'h-10 rounded-lg bg-current/15 text-[15px] font-bold hover:bg-current/30 @2xl:h-11 @2xl:text-sm'

export function SeenForm({ game, onDone, onCancel }: Props) {
  const { t } = useTranslation()
  const today = nowValue(false)
  const [when, setWhen] = useState<(typeof WHEN)[number]>('none')
  const [day, setDay] = useState(today)
  const first = useRef<HTMLButtonElement>(null)
  // O botão "Já vi" some ao abrir: o foco vem para a escolha marcada.
  useEffect(() => first.current?.focus(), [])

  const done = (score: number | null) => {
    if (when === 'none') return onDone(null, score)
    // A data é lida no fuso da instância; o meio-dia não muda de dia.
    onDone(when === 'today' || !day ? nowValue(true) : `${day}T12:00`, score)
  }

  return (
    <div
      role="group"
      aria-label={t(game ? 'discover.askGame' : 'discover.ask')}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      className="flex min-w-0 flex-col justify-center gap-2.5 @2xl:gap-1.5"
    >
      <div className="flex items-center gap-1.5">
        <span className="hidden w-16 flex-none text-sm @2xl:block">{t('discover.when')}</span>
        {WHEN.map((option) =>
          option === 'other' && when === 'other' ? (
            <input
              key={option}
              type="date"
              aria-label={t(game ? 'discover.dayGame' : 'discover.day')}
              value={day}
              max={today}
              autoFocus
              onChange={(event) => setDay(event.target.value)}
              className="h-10 w-[9.5rem] min-w-0 rounded-full bg-(--ink) px-3 text-[13px] font-semibold text-(--paper) @2xl:h-9"
            />
          ) : (
            <button
              key={option}
              ref={option === 'none' ? first : undefined}
              type="button"
              aria-pressed={when === option}
              onClick={() => setWhen(option)}
              className={CHIP}
            >
              {t(`discover.date.${option}`)}
            </button>
          ),
        )}
        <button
          type="button"
          aria-label={t('common.cancel')}
          title={t('common.cancel')}
          onClick={onCancel}
          className="ml-auto grid size-10 flex-none place-items-center rounded-full hover:bg-current/15 @2xl:size-9"
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="hidden w-16 flex-none text-sm @2xl:block">{t('discover.score')}</span>
        <div className="grid min-w-0 flex-1 grid-cols-6 gap-1 @2xl:flex">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => (
            <button
              key={score}
              type="button"
              aria-label={t('discover.scoreOf', { n: score })}
              onClick={() => done(score)}
              className={`${NOTE} @2xl:max-w-9 @2xl:min-w-0 @2xl:flex-1`}
            >
              {score}
            </button>
          ))}
          <button
            type="button"
            onClick={() => done(null)}
            className={`${NOTE} col-span-2 text-[13px] whitespace-nowrap @2xl:flex-none @2xl:bg-transparent @2xl:px-2`}
          >
            {t('discover.noScore')}
          </button>
        </div>
      </div>
    </div>
  )
}
