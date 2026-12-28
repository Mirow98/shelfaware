// A anotação da pessoa: o texto, e "Salvar" só quando mudou.
import { useState } from 'react'

type Props = { note: string; label: string; saveLabel: string; onSave: (note: string) => void }

export function NoteField({ note, label, saveLabel, onSave }: Props) {
  const [draft, setDraft] = useState(note)
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(draft)
      }}
    >
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {label}
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={3}
          maxLength={5000}
          className="rounded-lg bg-white/10 p-3 text-sm font-normal text-ink"
        />
      </label>
      {draft !== note && (
        <button type="submit" className="h-11 self-start rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
          {saveLabel}
        </button>
      )}
    </form>
  )
}
