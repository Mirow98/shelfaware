import { Plus, Tag, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTags } from '../../app/library'
import { useNotify } from '../../app/notify'
import { Chip } from '../ui/chip'

const MAX_LENGTH = 40
const MAX_TAGS = 20

/** Comparação sem caixa nem acentos, como o servidor faz. */
const fold = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim()

type Props = { tags: string[]; onChange: (tags: string[], message: string) => void }

export function TagEditor({ tags, onChange }: Props) {
  const { t } = useTranslation()
  const notify = useNotify()
  const [typed, setTyped] = useState('')
  const all = useTags()
  const key = fold(typed)

  const taken = new Set(tags.map(fold))
  const suggestions = (all.data ?? []).filter((tag) => !taken.has(fold(tag)) && fold(tag).includes(key))

  const add = (name: string) => {
    setTyped('')
    // "Rever" e "rever" são a mesma tag: vale a que já existe.
    const known = all.data?.find((tag) => fold(tag) === fold(name)) ?? name.trim()
    if (!fold(known) || taken.has(fold(known))) return
    if (tags.length >= MAX_TAGS) return notify(t('card.tagLimit', { max: MAX_TAGS }))
    onChange([...tags, known], t('card.tagAdded', { tag: known }))
  }

  return (
    <section aria-label={t('card.tags')} className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{t('card.tags')}</h3>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                aria-label={t('card.removeTag', { tag })}
                onClick={() =>
                  onChange(
                    tags.filter((other) => other !== tag),
                    t('card.tagRemoved', { tag }),
                  )
                }
                className="flex h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-sidebar"
              >
                <Tag size={15} aria-hidden="true" />
                {tag}
                <X size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          add(typed)
        }}
      >
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={MAX_LENGTH}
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
    </section>
  )
}
