// As tags da pessoa na linha dos gêneros: cada uma com o "x", e um "+" no fim.
import { Link } from '@tanstack/react-router'
import { Plus, Tag, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTagEdit } from '../../app/tags'
import { TagAdder } from '../card/TagAdder'
import type { Title } from '../title'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { CHIP } from './chips'
import { useTitleSave } from './useTitleSave'

/** `alone`: sem gêneros nem tags, o "+" diz o que faz. */
export function OwnTags({ title, alone }: { title: Title; alone: boolean }) {
  const { t } = useTranslation()
  const { save } = useTitleSave(title)
  const edit = useTagEdit(title.tags, (tags, message, action) => save({ tags }, message, action))
  const [open, setOpen] = useState(false)
  const plus = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)

  return (
    <>
      {title.tags.map((tag) => (
        <li key={`tag:${tag}`} className="flex max-w-full rounded-md border border-white/40">
          <Link
            to="/biblioteca"
            search={{ tags: [tag] }}
            aria-label={t('title.filterByTag', { tag })}
            className={`${CHIP} min-w-0 rounded-r-none hover:bg-white/10`}
          >
            <Tag size={14} aria-hidden="true" className="flex-none" />
            <span className="truncate">{tag}</span>
          </Link>
          <button
            type="button"
            aria-label={t('card.removeTag', { tag })}
            onClick={() => {
              edit.remove(tag)
              // O botão vai sumir: o foco fica no "+".
              plus.current?.focus()
            }}
            className="grid h-11 w-11 flex-none place-items-center rounded-r-md hover:bg-white/10 md:h-8 md:w-8"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </li>
      ))}
      <li>
        <DialogRoot open={open} onOpenChange={setOpen}>
          <DialogTrigger
            ref={plus}
            aria-label={alone ? undefined : t('title.addTag')}
            title={t('title.addTag')}
            className={alone ? `${CHIP} bg-white/10 hover:bg-white/20` : 'grid size-11 place-items-center rounded-md bg-white/10 hover:bg-white/20 md:size-8'}
          >
            <Plus size={16} aria-hidden="true" />
            {alone && t('title.addTag')}
          </DialogTrigger>
          <DialogPanel
            title={t('title.addTag')}
            description={title.title}
            closeLabel={t('common.close')}
            top
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              input.current?.focus()
            }}
          >
            <TagAdder edit={edit} inputRef={input} onAdded={() => setOpen(false)} />
          </DialogPanel>
        </DialogRoot>
      </li>
    </>
  )
}
