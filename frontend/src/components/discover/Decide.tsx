// "Decidir por mim": poucas perguntas e um título sorteado.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Check, Dices, Play } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../api/client'
import { useRefreshLibrary } from '../../app/changes'
import { drawKey, drawTitle, SUGGESTED, type DrawAnswers, type Picked } from '../../app/discover'
import { useNotify } from '../../app/notify'
import { SessionExpired, unwrap, useMe } from '../../app/session'
import { CoverLink } from '../CoverLink'
import { genreName } from '../dashboard/genreNames'
import { Poster } from '../Poster'
import { Chip } from '../ui/chip'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import type { Status } from '../../routes/library-search'
import { durationText, reasonText } from './text'

const SPANS = ['night', 'weekend', 'weeks'] as const
const TIMES = [...SPANS, 'any'] as const
const ORIGINS = ['queue', 'held', 'new'] as const
type Span = (typeof SPANS)[number]

const MAIN = 'flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-bold text-sidebar hover:opacity-90 disabled:opacity-40'
const OTHER = 'flex h-11 items-center gap-2 rounded-full bg-control px-4 text-sm font-semibold hover:bg-selected disabled:opacity-40'

export function Decide({ media }: { media: string }) {
  const { t } = useTranslation()
  const heading = useId()
  const [open, setOpen] = useState<Span | 'choose' | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)

  const show = (what: Span | 'choose', button: HTMLButtonElement) => {
    opener.current = button
    setOpen(what)
  }

  return (
    <section aria-labelledby={heading} className="@container flex h-full min-w-0 flex-col rounded-2xl bg-control p-4 md:p-5">
      <div className="flex items-center gap-3.5">
        <span className="grid size-[52px] flex-none place-items-center rounded-[14px] bg-ink text-sidebar">
          <Dices size={28} aria-hidden="true" />
        </span>
        <h2 id={heading} className="text-xl leading-6 font-extrabold">
          {t('discover.decide.title')}
        </h2>
      </div>
      <p className="mt-3.5 mb-3 text-sm leading-5 text-soft">{t('discover.decide.intro')}</p>
      {/* Em linha no celular e quando o card tem a largura toda; ao lado do destaque, em coluna. */}
      <div className="grid grid-cols-3 gap-2 md:grid-cols-1 md:@lg:grid-cols-3">
        {SPANS.map((span) => (
          <button
            key={span}
            type="button"
            onClick={(event) => show(span, event.currentTarget)}
            className="flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl bg-selected px-2 py-1.5 text-center text-[13px] leading-4 font-bold hover:brightness-125 md:flex-row md:justify-between md:gap-2 md:px-4 md:text-left md:text-[15px]"
          >
            {t(`discover.decide.time.${span}`)}
            <span className="text-xs font-normal text-soft">{t(`discover.decide.range.${span}`)}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={(event) => show('choose', event.currentTarget)}
        className="mt-3 -ml-3 h-11 self-start rounded-full px-3 text-sm font-semibold hover:bg-selected md:mt-auto"
      >
        {t('discover.decide.more')}
      </button>
      <DialogRoot open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogPanel
          wide
          title={t('discover.decide.title')}
          description={t('discover.decide.help')}
          closeLabel={t('common.close')}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            opener.current?.focus()
          }}
        >
          {open !== null && <Drawing start={open === 'choose' ? null : open} media={media} />}
        </DialogPanel>
      </DialogRoot>
    </section>
  )
}

/** As perguntas e, depois, o sorteado. `start` é o tempo já escolhido no card. */
function Drawing({ start, media }: { start: Span | null; media: string }) {
  const { t, i18n } = useTranslation()
  const notify = useNotify()
  const me = useMe()
  const types = SUGGESTED.filter((type) => me.media_types.includes(type))
  const [answers, setAnswers] = useState<DrawAnswers>({
    origin: 'queue',
    time: start ?? 'any',
    media: types.find((type) => type === media),
  })
  const [drawn, setDrawn] = useState<{ pick: Picked; seen: string[] } | null>(null)
  const [drawing, setDrawing] = useState(start !== null)
  // Quantos cabem nas respostas e que gêneros há: o sorteado daqui não é usado.
  const options = useQuery({
    queryKey: ['discover', 'pick', answers],
    queryFn: () => drawTitle(answers),
    enabled: !drawn,
    placeholderData: keepPreviousData,
    gcTime: 0,
  })

  const draw = async (seen: string[]) => {
    setDrawing(true)
    try {
      const data = await drawTitle(answers, seen)
      if (!data.pick) return setDrawn(null)
      const key = drawKey(data.pick)
      setDrawn({ pick: data.pick, seen: data.restarted ? [key] : [...seen, key] })
    } catch (error) {
      if (!(error instanceof SessionExpired)) notify(t('discover.decide.failed'))
    } finally {
      setDrawing(false)
    }
  }

  // Quem escolheu o tempo no card já quer o título.
  const started = useRef(false)
  useEffect(() => {
    if (start === null || started.current) return
    started.current = true
    void draw([])
  })

  if (drawn) {
    return (
      <Result
        key={drawKey(drawn.pick)}
        pick={drawn.pick}
        origin={answers.origin ?? 'queue'}
        busy={drawing}
        onAgain={() => void draw(drawn.seen)}
        onChange={() => setDrawn(null)}
      />
    )
  }

  // Sem a contagem ainda, o primeiro sorteio está a caminho.
  if (drawing && start !== null) {
    return (
      <p role="status" className="min-h-40 text-sm text-soft">
        {t('discover.decide.drawing')}
      </p>
    )
  }

  const change = (next: Partial<DrawAnswers>) => setAnswers((now) => ({ ...now, ...next }))
  const count = options.data?.count
  const genres = (options.data?.genres ?? [])
    .map((name) => ({ name, label: genreName(name, i18n.language) }))
    .sort((a, b) => a.label.localeCompare(b.label, i18n.language))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Question label={t('discover.decide.howLong')}>
        {TIMES.map((time) => (
          <Chip key={time} on={answers.time === time} onClick={() => change({ time })}>
            {t(`discover.decide.time.${time}`)}
            {time !== 'any' && time !== 'weeks' && ` (${t(`discover.decide.range.${time}`)})`}
          </Chip>
        ))}
      </Question>
      <Question label={t('discover.decide.what')}>
        <Chip on={!answers.media} onClick={() => change({ media: undefined, genre: undefined })}>
          {t('discover.decide.any')}
        </Chip>
        {types.map((type) => (
          <Chip key={type} on={answers.media === type} onClick={() => change({ media: type, genre: undefined })}>
            {t(`mediaOne.${type}`)}
          </Chip>
        ))}
      </Question>
      <Question label={t('discover.decide.genre')} scroll>
        <Chip on={!answers.genre} onClick={() => change({ genre: undefined })}>
          {t('discover.decide.any')}
        </Chip>
        {genres.map(({ name, label }) => (
          <Chip key={name} on={answers.genre === name} onClick={() => change({ genre: name })}>
            {label}
          </Chip>
        ))}
      </Question>
      <Question label={t('discover.decide.from')}>
        {ORIGINS.map((origin) => (
          <Chip key={origin} on={answers.origin === origin} onClick={() => change({ origin, genre: undefined })}>
            {t(`discover.decide.origin.${origin}`)}
          </Chip>
        ))}
      </Question>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="min-w-0 text-sm text-soft">
          {count === undefined ? '' : count ? t('discover.decide.count', { count }) : t('discover.decide.none')}
        </p>
        {count === 0 && answers.origin === 'queue' && (
          <button
            type="button"
            onClick={() => change({ origin: 'held', genre: undefined })}
            className="h-11 rounded-full bg-control px-4 text-sm font-semibold hover:bg-selected"
          >
            {t('discover.decide.lookHeld')}
          </button>
        )}
        <button type="button" disabled={!count || drawing} onClick={() => void draw([])} className={MAIN}>
          <Dices size={17} aria-hidden="true" />
          {t('discover.decide.choose')}
        </button>
      </div>
    </div>
  )
}

function Question({ label, scroll, children }: { label: string; scroll?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p aria-hidden="true" className="mb-1.5 text-sm font-semibold">
        {label}
      </p>
      <div role="group" aria-label={label} className={`flex gap-1.5 p-0.5 ${scroll ? 'overflow-x-auto' : 'flex-wrap'}`}>
        {children}
      </div>
    </div>
  )
}

type ResultProps = { pick: Picked; origin: (typeof ORIGINS)[number]; busy: boolean; onAgain: () => void; onChange: () => void }

function Result({ pick, origin, busy, onAgain, onChange }: ResultProps) {
  const { t, i18n } = useTranslation()
  const notify = useNotify()
  const refreshLibrary = useRefreshLibrary()
  const game = pick.media_type === 'game'
  // Como voltar atrás depois de começar; `null` enquanto não começou.
  const [started, setStarted] = useState<{ undo: (() => Promise<void>) | null } | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async (work: () => Promise<void>) => {
    setSaving(true)
    try {
      await work()
      refreshLibrary()
    } catch (error) {
      if (!(error instanceof SessionExpired)) notify(t('card.saveFailed', { title: pick.title }))
    } finally {
      setSaving(false)
    }
  }

  const status = async (item: number, value: Status) => {
    unwrap(
      await api.PATCH('/api/shelfaware/v1/items/{item_id}/', {
        params: { path: { item_id: item } },
        body: { status: value },
      }),
    )
  }

  const begin = () =>
    save(async () => {
      // Da fila: o título já está na biblioteca.
      const queued = pick.item_id
      if (queued !== null) {
        await status(queued, 'In progress')
        // Volta ao que era: na fila, adquirido ou desejado.
        setStarted({ undo: () => status(queued, pick.status ?? 'Planning') })
        return
      }
      const { entry_id } = unwrap(
        await api.POST('/api/shelfaware/v1/library/', {
          body: { media_type: pick.media_type, source: pick.source, media_id: pick.media_id, status: 'In progress' },
        }),
      )
      setStarted({
        undo:
          entry_id === null
            ? null
            : async () => {
                const { response } = await api.DELETE('/api/shelfaware/v1/entries/{media_type}/{entry_id}/', {
                  params: { path: { media_type: pick.media_type, entry_id } },
                })
                if (!response.ok) throw new Error('undo failed')
              },
      })
    })

  const fits = pick.total === null ? null : pick.total <= 180 ? 'night' : pick.total <= 720 ? 'weekend' : 'weeks'
  const time = [durationText(pick, t), t(fits ? `discover.decide.fits.${fits}` : 'discover.decide.unknownTime')]
    .filter(Boolean)
    .join(', ')
  const about = [
    t(`mediaOne.${pick.media_type}`),
    pick.year,
    pick.genres
      .slice(0, 3)
      .map((name) => genreName(name, i18n.language))
      .join(', '),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:gap-5">
      <CoverLink item={pick} className="block w-32 flex-none self-center overflow-hidden rounded-lg sm:w-[220px] sm:self-start">
        <Poster title={pick} large />
      </CoverLink>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm text-soft">
          {origin === 'held'
            ? t('discover.decide.fromHeld')
            : origin === 'queue' || !pick.reason
              ? t('discover.decide.fromQueue')
              : reasonText(pick.reason, t, i18n.language)}
        </p>
        <h3 aria-live="polite" className="text-2xl leading-7 font-extrabold break-words sm:text-4xl sm:leading-10">
          {pick.title}
        </h3>
        <p className="text-sm text-soft">{about}</p>
        <p className="text-sm font-semibold">{time}</p>
        <p className="line-clamp-5 text-sm leading-[21px]">{pick.synopsis}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          {started ? (
            <>
              <span className="flex h-11 items-center gap-2 text-sm font-bold">
                <Check size={17} aria-hidden="true" />
                {t(game ? 'discover.decide.startedGame' : 'discover.decide.started')}
              </span>
              {started.undo && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void save(async () => {
                      await started.undo!()
                      setStarted(null)
                    })
                  }
                  className="h-11 rounded-full px-3 text-sm font-bold underline"
                >
                  {t('common.undo')}
                </button>
              )}
            </>
          ) : (
            // O que ainda não saiu não se começa: o sorteio só traz o que saiu.
            <button type="button" disabled={saving} onClick={() => void begin()} className={MAIN}>
              <Play size={16} aria-hidden="true" />
              {t(game ? 'discover.decide.startGame' : 'discover.decide.start')}
            </button>
          )}
          <button type="button" disabled={busy} onClick={onAgain} className={OTHER}>
            {t('discover.decide.again')}
          </button>
          <button type="button" onClick={onChange} className="h-11 rounded-full px-3 text-sm font-semibold hover:bg-control">
            {t('discover.decide.change')}
          </button>
        </div>
      </div>
    </div>
  )
}
