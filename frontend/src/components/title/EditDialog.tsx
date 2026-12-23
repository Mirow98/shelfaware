// Datas, horas e anotação de cada vez que o título foi visto ou jogado.
import { useBlocker } from '@tanstack/react-router'
import { Pencil, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useDeleteEntry, useEditEntry } from '../../app/recording'
import { HttpError } from '../../app/session'
import type { TitleData, Viewing } from '../../app/titleData'
import type { Title } from '../title'
import { ConfirmDialog } from '../ui/confirm'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { DateInput } from './DateInput'
import { dateValue, FIELD, SAVE } from './fields'

export function EditDialog({ title, data, className }: { title: Title; data: TitleData; className: string }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  const [removing, setRemoving] = useState(false)
  const remove = useDeleteEntry()
  // Uma série guarda só a anotação: as datas são dos episódios.
  const series = title.media_type === 'tv'
  const viewings = data.viewings
  const viewing = viewings.find((one) => one.id === chosen) ?? viewings[0]
  const label = t(series ? 'edit.note' : 'edit.button')

  const leave = () => !dirty || window.confirm(t('edit.discard'))
  useBlocker({
    shouldBlockFn: () => !leave(),
    enableBeforeUnload: () => dirty,
    disabled: !dirty,
  })

  if (!viewing) return null

  const close = () => {
    setDirty(false)
    setChosen(null)
    setOpen(false)
  }

  const change = (next: boolean) => {
    if (!next && !leave()) return
    if (!next) {
      setDirty(false)
      setChosen(null)
    }
    setOpen(next)
  }

  return (
    <DialogRoot open={open} onOpenChange={change}>
      <DialogTrigger className={className}>
        <Pencil size={17} aria-hidden="true" />
        {label}
      </DialogTrigger>
      <DialogPanel title={title.title} description={label} closeLabel={t('common.close')}>
        {!series && viewings.length > 1 && (
          <label className="flex flex-col gap-1 text-sm text-quiet">
            {t('edit.which')}
            <select
              value={viewing.id}
              onChange={(event) => {
                if (!leave()) return
                setDirty(false)
                setChosen(Number(event.target.value))
              }}
              className={FIELD}
            >
              {viewings.map((one, index) => {
                const date = one.end_date ?? one.start_date
                const name = t('edit.viewing', { n: viewings.length - index })
                return (
                  <option key={one.id} value={one.id}>
                    {date ? `${name}, ${formatDay(date, i18n.language)}` : name}
                  </option>
                )
              })}
            </select>
          </label>
        )}
        <Form
          key={viewing.id}
          title={title}
          viewing={viewing}
          time={data.track_time}
          onDirty={setDirty}
          onSaved={close}
        />
        {/* A única vez fica: tirar o título da biblioteca é no Yamtrack. */}
        {!series && viewings.length > 1 && (
          <button
            type="button"
            aria-disabled={remove.isPending}
            onClick={() => !remove.isPending && setRemoving(true)}
            className="flex h-11 flex-none items-center justify-center gap-2 rounded-lg text-sm font-semibold hover:bg-control aria-disabled:opacity-60"
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('edit.deleteThis')}
          </button>
        )}
        <ConfirmDialog
          open={removing}
          title={t('edit.deleteTitle')}
          description={t(title.media_type === 'game' ? 'edit.deletePlay' : 'edit.deleteViewing')}
          confirm={t('edit.delete')}
          cancel={t('common.cancel')}
          closeLabel={t('common.close')}
          onConfirm={() => remove.mutate({ title, entry: viewing.id }, { onSuccess: close })}
          onClose={() => setRemoving(false)}
        />
      </DialogPanel>
    </DialogRoot>
  )
}

type FormProps = {
  title: Title
  viewing: Viewing
  time: boolean
  onDirty: (dirty: boolean) => void
  onSaved: () => void
}

function Form({ title, viewing, time, onDirty, onSaved }: FormProps) {
  const { t } = useTranslation()
  const edit = useEditEntry()
  const media = title.media_type
  const initial = {
    start_date: dateValue(viewing.start_date, time),
    end_date: dateValue(viewing.end_date, time),
    hours: String(Math.floor(viewing.progress / 60)),
    minutes: String(viewing.progress % 60),
    notes: viewing.notes,
  }
  const [values, setValues] = useState(initial)
  const [wrong, setWrong] = useState(false)

  const set = (name: keyof typeof initial, value: string) => {
    const next = { ...values, [name]: value }
    setValues(next)
    setWrong(false)
    onDirty((Object.keys(next) as (keyof typeof initial)[]).some((key) => next[key] !== initial[key]))
  }

  // Só o que mudou: o resto fica como o Yamtrack gravou.
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (edit.isPending) return
    if (values.start_date && values.end_date && values.end_date < values.start_date) return setWrong(true)
    const played = Number(values.hours || 0) * 60 + Number(values.minutes || 0)
    const change = {
      ...(values.start_date !== initial.start_date && { start_date: values.start_date || null }),
      ...(values.end_date !== initial.end_date && { end_date: values.end_date || null }),
      ...((values.hours !== initial.hours || values.minutes !== initial.minutes) && { progress: played }),
      ...(values.notes !== initial.notes && { notes: values.notes }),
    }
    if (!Object.keys(change).length) return onSaved()
    edit.mutate({ title, entry: viewing.id, change }, { onSuccess: onSaved })
  }

  const refused = wrong || (edit.error instanceof HttpError && edit.error.reason === 'end_before_start')

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {media !== 'tv' && (
        <>
          <DateInput label={t('edit.start')} time={time} value={values.start_date} onChange={(value) => set('start_date', value)} />
          <DateInput label={t('edit.end')} time={time} value={values.end_date} onChange={(value) => set('end_date', value)} />
        </>
      )}
      {media === 'game' && (
        <div className="flex gap-2">
          <NumberInput label={t('quick.hours')} value={values.hours} onChange={(value) => set('hours', value)} />
          <NumberInput label={t('quick.minutes')} value={values.minutes} onChange={(value) => set('minutes', value)} />
        </div>
      )}
      <label className="flex flex-col gap-1 text-sm text-quiet">
        {t('edit.note')}
        <textarea
          rows={5}
          value={values.notes}
          onChange={(event) => set('notes', event.target.value)}
          className={`${FIELD} h-auto py-2`}
        />
      </label>
      {refused && (
        <p role="alert" className="text-sm font-semibold">
          {t('edit.endBeforeStart')}
        </p>
      )}
      <button type="submit" aria-disabled={edit.isPending} className={SAVE}>
        {edit.isPending ? t('card.saving') : t('edit.save')}
      </button>
    </form>
  )
}

function NumberInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-quiet">
      {label}
      <input type="number" min={0} value={value} onChange={(event) => onChange(event.target.value)} className={FIELD} />
    </label>
  )
}
