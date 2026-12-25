// Pôr e tirar as tags de um título, com "Desfazer" no aviso.
import { useTranslation } from 'react-i18next'
import { useTags } from './library'
import { useNotify, type NoticeAction } from './notify'
import { fold } from './text'

export const MAX_TAG_LENGTH = 40
const MAX_TAGS = 20

export type WriteTags = (tags: string[], message: string, action?: NoticeAction) => void

export function useTagEdit(tags: string[], write: WriteTags) {
  const { t } = useTranslation()
  const notify = useNotify()
  const all = useTags()
  const taken = new Set(tags.map(fold))
  const added = (tag: string) => t('card.tagAdded', { tag })
  const removed = (tag: string) => t('card.tagRemoved', { tag })
  const change = (next: string[], message: string, back: string) =>
    write(next, message, { label: t('common.undo'), run: () => write(tags, back) })

  const add = (name: string) => {
    // "Rever" e "rever" são a mesma tag: vale a que já existe.
    const known = all.data?.find((tag) => fold(tag) === fold(name)) ?? name.trim()
    if (!fold(known) || taken.has(fold(known))) return
    if (tags.length >= MAX_TAGS) return notify(t('card.tagLimit', { max: MAX_TAGS }))
    change([...tags, known], added(known), removed(known))
  }
  const remove = (tag: string) =>
    change(
      tags.filter((other) => other !== tag),
      removed(tag),
      added(tag),
    )

  return {
    /** Todas as tags da pessoa, as deste título marcadas. */
    options: [...new Set([...(all.data ?? []), ...tags])]
      .sort((one, other) => one.localeCompare(other))
      .map((tag) => ({ key: tag, label: tag, chosen: tags.includes(tag) })),
    toggle: (tag: string) => (tags.includes(tag) ? remove(tag) : add(tag)),
    add,
    remove,
  }
}
