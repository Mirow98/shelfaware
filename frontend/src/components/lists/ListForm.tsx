// Criar e editar uma lista: o nome, como ela se enche e, se for meta, as datas.
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useFacets, useTags } from '../../app/library'
import { useListPreview, useListWrites, type ListCard, type ListCreate, type Rules } from '../../app/lists'
import { formatMinutes } from '../../app/record'
import { useMe } from '../../app/session'
import { fold } from '../../app/text'
import { STATUSES } from '../../routes/library-search'
import { genreName } from '../dashboard/genreNames'
import { dayKey, daysBetween, parseDay } from '../home/releaseDays'
import { Poster } from '../Poster'
import { Chip } from '../ui/chip'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { MultiChoice } from '../ui/MultiChoice'
import { YearRange } from '../YearRange'
import { rate } from './pace'
import { rateText } from './text'

export type Draft = {
  name: string
  description: string
  automatic: boolean
  isGoal: boolean
  start: string
  end: string
  countBefore: boolean
  rules: Rules
}

/** O que uma lista nova já leva: os títulos de outra, ou os dados. */
export type Seed = Partial<Draft> & Pick<ListCreate, 'items' | 'copy_from'> & { copy_left?: boolean }

type Props = {
  /** A lista que se edita; sem ela, é uma nova. */
  list?: ListCard
  seed?: Seed
  /** O que já há para fazer, para a dica do ritmo. */
  toDo?: { count: number; minutes: number }
  today?: string
  onClose: () => void
  onSaved?: (id: number) => void
}

const FIELD = 'h-11 w-full rounded-lg bg-control px-3 text-base placeholder:text-quiet'
const SCORES = [7, 8, 9]
const DURATIONS = [100, 120, 180]

/** O último dia do mês que vem. */
function nextMonthEnd(today: string): string {
  const day = parseDay(today)
  return dayKey(new Date(day.getFullYear(), day.getMonth() + 2, 0))
}

/** Só o que filtra: campo vazio não vai ao servidor. */
function cleaned(rules: Rules): Rules {
  return Object.fromEntries(
    Object.entries(rules).filter(([, value]) => value !== undefined && value !== null && !(Array.isArray(value) && !value.length)),
  ) as Rules
}

export function ListForm({ list, seed, toDo, today: told, onClose, onSaved }: Props) {
  const { t } = useTranslation()
  const writes = useListWrites()
  // Sem o dia do servidor (na página de um título), vale o do aparelho.
  const [today] = useState(() => told ?? dayKey(new Date()))
  const [draft, setDraft] = useState<Draft>(() => ({
    name: list?.name ?? seed?.name ?? '',
    description: list?.description ?? seed?.description ?? '',
    automatic: list?.automatic ?? seed?.automatic ?? false,
    isGoal: list ? !!list.goal : (seed?.isGoal ?? false),
    start: list?.goal?.start ?? seed?.start ?? today,
    end: list?.goal?.end ?? seed?.end ?? nextMonthEnd(today),
    countBefore: list?.goal?.count_before ?? seed?.countBefore ?? false,
    rules: list?.rules ?? seed?.rules ?? {},
  }))
  const [people, setPeople] = useState(list?.collaborators.join(', ') ?? '')
  const [front, setFront] = useState(list?.front_mode ?? 'first')
  const set = (change: Partial<Draft>) => setDraft((now) => ({ ...now, ...change }))

  const goal = !draft.automatic && draft.isGoal
  const badDates = goal && !(draft.start && draft.end && draft.end >= draft.start)
  const rules = cleaned(draft.rules)
  const noFilter = draft.automatic && !Object.keys(rules).length
  const blocked = !draft.name.trim() || badDates || noFilter || writes.pending

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (blocked) return
    const names = people.split(',').map((one) => one.trim()).filter(Boolean)
    const common = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      front,
      goal: goal ? { start: draft.start, end: draft.end, count_before: draft.countBefore } : null,
      rules: draft.automatic ? rules : null,
    }
    if (list) {
      const done = await writes.change(list.id, { ...common, ...(list.is_owner && { collaborators: names }) })
      if (!done) return
      onClose()
      onSaved?.(list.id)
      return
    }
    const made = await writes.create({
      ...common,
      collaborators: names,
      items: seed?.items,
      copy_from: seed?.copy_from,
      copy_left: !!seed?.copy_left,
    })
    if (!made) return
    onClose()
    onSaved?.(made.id)
  }

  const title = list ? t('lists.form.edit') : t(goal ? 'lists.form.newGoal' : 'lists.form.newList')

  return (
    <DialogRoot open onOpenChange={(next) => !next && onClose()}>
      <DialogPanel
        wide
        top
        title={title}
        description={t(list ? 'lists.form.aboutEdit' : 'lists.form.about')}
        closeLabel={t('common.close')}
      >
        <form onSubmit={save} className="flex flex-col gap-4">
          <Label text={t('lists.form.name')}>
            <input
              className={FIELD}
              value={draft.name}
              maxLength={255}
              placeholder={t('lists.form.namePlaceholder')}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Label>
          <Label text={t('lists.form.description')}>
            <textarea
              className={`${FIELD} h-20 resize-y py-2.5`}
              value={draft.description}
              maxLength={5000}
              onChange={(event) => set({ description: event.target.value })}
            />
          </Label>

          {/* Uma cópia leva os títulos: ela não pode se encher sozinha. */}
          {!list && !seed?.items && !seed?.copy_from && (
            <fieldset>
              <legend className="pb-1.5 text-sm font-semibold">{t('lists.form.how')}</legend>
              <div className="grid grid-cols-2 gap-3">
                {([false, true] as const).map((automatic) => (
                  <label key={String(automatic)} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg bg-bg px-3.5 py-2.5">
                    <input
                      type="radio"
                      name="how"
                      checked={draft.automatic === automatic}
                      onChange={() => set({ automatic })}
                      className="mt-0.5 size-5 flex-none accent-ink"
                    />
                    <span>
                      <strong>{t(automatic ? 'lists.form.auto' : 'lists.form.manual')}</strong>
                      <span className="block text-sm text-quiet">{t(automatic ? 'lists.form.autoHint' : 'lists.form.manualHint')}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {draft.automatic ? (
            <Filters rules={draft.rules} onChange={(change) => set({ rules: { ...draft.rules, ...change } })} none={noFilter} />
          ) : (
            <div className="flex flex-col gap-3 rounded-xl bg-bg px-3.5 py-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                <input type="checkbox" checked={draft.isGoal} onChange={() => set({ isGoal: !draft.isGoal })} className="size-5 flex-none accent-ink" />
                {t('lists.form.isGoal')}
              </label>
              {draft.isGoal && <GoalFields draft={draft} set={set} bad={badDates} toDo={toDo} today={today} />}
            </div>
          )}

          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">{t('lists.form.people')}</summary>
            <div className="flex flex-col gap-3.5 pt-1">
              {(!list || list.is_owner) && (
                <Label text={t('lists.form.collaborators')}>
                  <input
                    className={FIELD}
                    value={people}
                    placeholder={t('lists.form.collaboratorsHint')}
                    autoCapitalize="none"
                    onChange={(event) => setPeople(event.target.value)}
                  />
                </Label>
              )}
              <Label text={t('lists.form.front')}>
                <select className={FIELD} value={front} onChange={(event) => setFront(event.target.value as typeof front)}>
                  <option value="first">{t('lists.form.frontFirst')}</option>
                  <option value="next">{t('lists.form.frontNext')}</option>
                </select>
              </Label>
            </div>
          </details>

          <div className="flex justify-end gap-2 border-t border-board pt-3">
            <button type="button" onClick={onClose} className="h-11 rounded-lg px-4 text-sm font-semibold text-soft hover:bg-control">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={blocked} className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar disabled:bg-control disabled:text-quiet">
              {t(list ? 'lists.form.save' : 'lists.form.create')}
            </button>
          </div>
        </form>
      </DialogPanel>
    </DialogRoot>
  )
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
      {text}
      {children}
    </label>
  )
}

type GoalProps = Pick<Props, 'toDo'> & {
  draft: Draft
  set: (change: Partial<Draft>) => void
  bad: boolean
  today: string
}

function GoalFields({ draft, set, bad, toDo, today }: GoalProps) {
  const { t } = useTranslation()

  // Quantos dias há pela frente, contando o primeiro se ainda não chegou.
  const days = draft.start > today ? daysBetween(draft.start, draft.end) + 1 : Math.max(1, daysBetween(today, draft.end))
  let hint: string
  if (bad) hint = t('lists.form.badDates')
  else if (!toDo) hint = t('lists.form.days', { count: daysBetween(draft.start, draft.end) + 1 })
  else if (!toDo.count) hint = t('lists.form.allCounted')
  else {
    const values = { count: toDo.count, rate: rateText(rate(Math.max(1, days), toDo.count), t), time: formatMinutes(toDo.minutes, t) }
    hint = t(toDo.minutes ? 'lists.form.toDoTime' : 'lists.form.toDo', values)
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Label text={t('lists.form.from')}>
          <input type="date" required className={`${FIELD} [color-scheme:dark]`} value={draft.start} onChange={(event) => set({ start: event.target.value })} />
        </Label>
        <Label text={t('lists.form.to')}>
          <input type="date" required className={`${FIELD} [color-scheme:dark]`} value={draft.end} onChange={(event) => set({ end: event.target.value })} />
        </Label>
      </div>
      <p aria-live="polite" className={`text-sm ${bad ? 'text-[#f7c46c]' : 'text-soft'}`}>
        {hint}
      </p>
      <fieldset>
        <legend className="text-sm font-semibold">{t('lists.form.counts')}</legend>
        {([false, true] as const).map((before) => (
          <label key={String(before)} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="radio"
              name="counts"
              checked={draft.countBefore === before}
              onChange={() => set({ countBefore: before })}
              className="size-5 flex-none accent-ink"
            />
            {t(before ? 'lists.form.before' : 'lists.form.fresh')}
          </label>
        ))}
      </fieldset>
    </>
  )
}

type FilterProps = { rules: Rules; onChange: (change: Partial<Rules>) => void; none: boolean }

/** Os mesmos filtros da Biblioteca, e quantos títulos passam por eles hoje. */
function Filters({ rules, onChange, none }: FilterProps) {
  const { t, i18n } = useTranslation()
  const me = useMe()
  const media = rules.media ?? 'all'
  const facets = useFacets(media).data
  const tags = useTags().data ?? []
  const preview = useListPreview(none ? null : cleaned(rules))

  const pick = (label: string, names: string[], chosen: string[] | undefined, key: 'genres' | 'tags' | 'platforms', show = (name: string) => name) => {
    const all = [...new Set([...names, ...(chosen ?? [])])]
    if (!all.length) return null
    const picked = new Set((chosen ?? []).map(fold))
    return (
      <div role="group" aria-label={label} className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold">{label}</p>
        <MultiChoice
          label={label}
          button={label}
          most={4}
          options={all.map((name) => ({ key: name, label: show(name), chosen: picked.has(fold(name)) }))}
          onToggle={(name) => {
            const rest = (chosen ?? []).filter((one) => fold(one) !== fold(name))
            onChange({ [key]: rest.length < (chosen?.length ?? 0) ? rest : [...rest, name] })
          }}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3.5 rounded-xl bg-bg p-3.5">
      <div role="group" aria-label={t('lists.form.media')} className="flex flex-wrap gap-2">
        <Chip on={!rules.media} onClick={() => onChange({ media: undefined })}>
          {t('lists.form.anyMedia')}
        </Chip>
        {(me.media_types as NonNullable<Rules['media']>[]).map((type) => (
          <Chip key={type} on={rules.media === type} onClick={() => onChange({ media: type })}>
            {t(`media.${type}`)}
          </Chip>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Label text={t('lists.form.status')}>
          <select className={FIELD} value={rules.status ?? ''} onChange={(event) => onChange({ status: (event.target.value || undefined) as Rules['status'] })}>
            <option value="">{t('lists.form.any')}</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`status.${status}`, { context: media })}
              </option>
            ))}
          </select>
        </Label>
        <Label text={t('lists.form.score')}>
          <select className={FIELD} value={rules.min_score ?? ''} onChange={(event) => onChange({ min_score: Number(event.target.value) || undefined })}>
            <option value="">{t('lists.form.any')}</option>
            {[...new Set([...SCORES, ...(rules.min_score ? [rules.min_score] : [])])].map((score) => (
              <option key={score} value={score}>
                {t('library.orMore', { score })}
              </option>
            ))}
          </select>
        </Label>
      </div>
      <Label text={t('lists.form.duration')}>
        <select className={FIELD} value={rules.max_minutes ?? ''} onChange={(event) => onChange({ max_minutes: Number(event.target.value) || undefined })}>
          <option value="">{t('lists.form.any')}</option>
          {[...new Set([...DURATIONS, ...(rules.max_minutes ? [rules.max_minutes] : [])])].map((minutes) => (
            <option key={minutes} value={minutes}>
              {t('lists.rule.time', { time: formatMinutes(minutes, t) })}
            </option>
          ))}
        </select>
      </Label>
      {pick(t('lists.form.genres'), facets?.genres ?? [], rules.genres, 'genres', (name) => genreName(name, i18n.language))}
      {pick(t('lists.form.tags'), tags, rules.tags, 'tags')}
      {pick(t('lists.form.platforms'), media === 'all' || media === 'game' ? (facets?.platforms ?? []) : [], rules.platforms, 'platforms')}
      {!!(facets?.first_year || rules.year_from || rules.year_to) && (
        <div role="group" aria-label={t('lists.form.years')} className="flex flex-col gap-1.5">
          <p className="text-sm font-semibold">{t('lists.form.years')}</p>
          <YearRange
            from={rules.year_from}
            to={rules.year_to}
            first={facets?.first_year}
            last={facets?.last_year}
            // Os campos dizem "from" e "to"; a regra, "year_from" e "year_to".
            onChange={(change) =>
              onChange({
                ...('from' in change && { year_from: change.from }),
                ...('to' in change && { year_to: change.to }),
              })
            }
          />
        </div>
      )}
      <div aria-live="polite">
        <strong>
          {none
            ? t('lists.form.needFilter')
            : preview.data && (preview.data.count ? t('lists.form.found', { count: preview.data.count }) : t('lists.form.foundNone'))}
        </strong>
        <div className="mt-2 flex min-h-18 gap-1.5 overflow-hidden">
          {!none &&
            preview.data?.sample.map((title) => (
              <div key={title.id} className="w-12 flex-none">
                <Poster title={title} bare />
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}
