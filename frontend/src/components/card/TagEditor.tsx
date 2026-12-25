import { Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MAX_TAG_LENGTH, useTagEdit, type WriteTags } from '../../app/tags'
import { MultiChoice } from '../ui/MultiChoice'

export function TagEditor({ tags, onChange }: { tags: string[]; onChange: WriteTags }) {
  const { t } = useTranslation()
  const edit = useTagEdit(tags, onChange)

  return (
    <section aria-label={t('card.tags')} className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{t('card.tags')}</h3>
      <MultiChoice
        label={t('card.tags')}
        button={t('choice.tags')}
        icon={<Tag size={15} aria-hidden="true" />}
        options={edit.options}
        onToggle={edit.toggle}
        onCreate={edit.add}
        maxLength={MAX_TAG_LENGTH}
      />
    </section>
  )
}
