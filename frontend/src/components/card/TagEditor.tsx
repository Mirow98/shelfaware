import { Tag, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTagEdit, type WriteTags } from '../../app/tags'
import { TagAdder } from './TagAdder'

export function TagEditor({ tags, onChange }: { tags: string[]; onChange: WriteTags }) {
  const { t } = useTranslation()
  const edit = useTagEdit(tags, onChange)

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
                onClick={() => edit.remove(tag)}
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
      <TagAdder edit={edit} />
    </section>
  )
}
