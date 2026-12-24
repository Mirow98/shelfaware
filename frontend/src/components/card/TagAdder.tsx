import { Plus } from 'lucide-react'
import { useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_TAG_LENGTH, type useTagEdit } from '../../app/tags'
import { Chip } from '../ui/chip'

type Props = {
  edit: ReturnType<typeof useTagEdit>
  onAdded?: () => void
  inputRef?: Ref<HTMLInputElement>
}

/** O campo de uma tag nova, com as que já existem como sugestão. */
export function TagAdder({ edit, onAdded, inputRef }: Props) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const suggestions = edit.suggestions(typed)

  const add = (name: string) => {
    setTyped('')
    if (edit.add(name)) onAdded?.()
  }

  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          add(typed)
        }}
      >
        <input
          ref={inputRef}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={MAX_TAG_LENGTH}
          aria-label={t('card.newTag')}
          placeholder={t('card.newTag')}
          className="h-11 min-w-0 flex-1 rounded-lg bg-bg px-3 placeholder:text-quiet"
        />
        <button type="submit" className="flex h-11 flex-none items-center gap-2 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected">
          <Plus size={16} aria-hidden="true" />
          {t('card.addTag')}
        </button>
      </form>
      {suggestions.length > 0 && (
        <div role="group" aria-label={t('card.suggestions')} className="flex flex-wrap gap-2">
          {suggestions.slice(0, 12).map((tag) => (
            <Chip key={tag} on={false} onClick={() => add(tag)}>
              <Plus size={14} aria-hidden="true" />
              {tag}
            </Chip>
          ))}
        </div>
      )}
    </>
  )
}
