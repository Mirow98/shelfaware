import { useRefreshLibrary, useTitleChange } from '../../app/changes'
import { useNotify, type NoticeAction } from '../../app/notify'
import type { components } from '../../api/schema'
import type { Title } from '../title'

type Change = components['schemas']['PatchedTitleChange']

/** Grava uma mudança feita na página e refaz o que depende dela. */
export function useTitleSave(title: Title) {
  const change = useTitleChange()
  const refresh = useRefreshLibrary()
  const notify = useNotify()

  const save = (patch: Change, message?: string, action?: NoticeAction) =>
    change.mutate(
      { title, change: patch },
      {
        onSuccess: () => {
          refresh()
          if (message) notify(message, action)
        },
      },
    )

  return { save, savingStatus: change.isPending && change.variables.change.status !== undefined }
}
