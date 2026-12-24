import { List } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListPicker } from '../card/ListPicker'
import { TagEditor } from '../card/TagEditor'
import type { Title } from '../title'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { useTitleSave } from './useTitleSave'

export function ListsAndTags({ title, className }: { title: Title; className: string }) {
  const { t } = useTranslation()
  const { save } = useTitleSave(title)
  const [open, setOpen] = useState(false)

  return (
    <DialogRoot open={open} onOpenChange={setOpen}>
      <DialogTrigger className={className}>
        <List size={17} aria-hidden="true" />
        {t('title.listsAndTags')}
      </DialogTrigger>
      <DialogPanel title={title.title} description={t('title.listsAndTags')} closeLabel={t('common.close')}>
        <ListPicker title={title} />
        <TagEditor tags={title.tags} onChange={(tags, message, action) => save({ tags }, message, action)} />
      </DialogPanel>
    </DialogRoot>
  )
}
