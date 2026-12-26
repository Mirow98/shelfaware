// Correções do agrupamento dos animes: separar, juntar e voltar, com "Desfazer".
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { endSession, SessionExpired, unwrap } from './session'

type Named = { id: number; title: string }
type Call = Promise<{ data?: components['schemas']['AnimeMoved']; error?: unknown; response: Response }>

export function useAnimeMoves() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()

  // Funções soltas, e não useMutation: o painel fecha antes de a resposta chegar.
  const failed = (title: Named, error: unknown) => {
    if (error instanceof SessionExpired) return endSession(client)
    notify(t('anime.failed', { title: title.title }))
    refresh()
  }

  const undo = async (title: Named, token: string) => {
    try {
      const { response } = await api.POST('/api/shelfaware/v1/items/{item_id}/group/undo/', {
        params: { path: { item_id: title.id } },
        body: { token },
      })
      if (!response.ok) return failed(title, response.status === 401 || response.status === 403 ? new SessionExpired() : null)
      notify(t('anime.undone'))
      refresh()
    } catch (error) {
      failed(title, error)
    }
  }

  const run = async (title: Named, call: () => Call, message: string) => {
    try {
      const { undo: token } = unwrap(await call())
      refresh()
      notify(message, { label: t('common.undo'), run: () => void undo(title, token) })
    } catch (error) {
      failed(title, error)
    }
  }

  const path = (title: Named) => ({ params: { path: { item_id: title.id } } })
  const move = (title: Named, other: number | null) =>
    api.PUT('/api/shelfaware/v1/items/{item_id}/group/', { ...path(title), body: { with: other } })

  return {
    separate: (title: Named) => run(title, () => move(title, null), t('anime.separated', { title: title.title })),
    join: (title: Named, other: Named) =>
      run(title, () => move(title, other.id), t('anime.joined', { title: title.title, other: other.title })),
    restore: (title: Named) =>
      run(title, () => api.DELETE('/api/shelfaware/v1/items/{item_id}/group/', path(title)), t('anime.restored', { title: title.title })),
  }
}
