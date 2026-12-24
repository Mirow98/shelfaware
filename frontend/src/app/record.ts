// A ação rápida de um card (próximo episódio, horas jogadas...) e o "Desfazer".
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import type { components } from '../api/schema'
import type { Title } from '../components/title'
import { patchTitles, useRefreshLibrary } from './changes'
import { useNotify } from './notify'
import { endSession, HttpError, SessionExpired, unwrap } from './session'

type Recorded = components['schemas']['Recorded']

export type QuickAction = NonNullable<Title['quick_action']>

/** 135 → "2 h 15 min". */
export function formatMinutes(minutes: number, t: TFunction): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && t('card.hours', { n: hours }), rest && t('card.minutes', { n: rest })].filter(Boolean).join(' ')
}

function doneMessage(kind: QuickAction, done: Recorded, t: TFunction): string {
  const { title, media_type, status } = done.title
  const key = kind === 'episode' && media_type === 'tv' ? 'series' : kind
  const message = t(`quick.done.${key}`, {
    title,
    season: done.season,
    episode: done.episode,
    time: formatMinutes(done.amount ?? 0, t),
    count: done.amount ?? 0,
  })
  // Só quando a ação foi o que concluiu: um jogo já concluído ainda ganha horas.
  return status === 'Completed' && kind !== 'hours' ? `${message} ${t('quick.completed')}` : message
}

/** Desfaz um registro pelo sinal que o servidor devolveu junto com ele. */
export function useUndo() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const { t } = useTranslation()

  // Fora de um useMutation: o card pode já ter saído da tela quando o aviso é usado.
  return async (id: number, token: string) => {
    try {
      const title = unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/progress/undo/', {
          params: { path: { item_id: id } },
          body: { token },
        }),
      )
      patchTitles(client, id, title)
      notify(t('quick.undone', { title: title.title }))
    } catch (error) {
      if (error instanceof SessionExpired) return endSession(client)
      notify(t('quick.undoFailed'))
    }
    refresh()
  }
}

export function useQuickAction() {
  const client = useQueryClient()
  const notify = useNotify()
  const refresh = useRefreshLibrary()
  const undo = useUndo()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: async ({ title, amount, date }: { title: Title; amount?: number; date?: string | null }) =>
      unwrap(
        await api.POST('/api/shelfaware/v1/items/{item_id}/progress/', {
          params: { path: { item_id: title.id } },
          body: { amount, date },
        }),
      ),
    onSuccess: (done, { title }) => {
      patchTitles(client, done.title.id, done.title)
      refresh()
      notify(doneMessage(title.quick_action!, done, t), {
        label: t('common.undo'),
        run: () => void undo(title.id, done.undo),
      })
    },
    onError: (error, { title }) => {
      if (error instanceof SessionExpired) return
      const { status, reason } = error instanceof HttpError ? error : ({} as HttpError)
      const key =
        status === 503
          ? 'card.providerFailed'
          : reason === 'nothing_to_watch'
            ? 'quick.nothingToWatch'
            : reason === 'not_available'
              ? 'quick.notAvailable'
              : 'card.saveFailed'
      notify(t(key, { title: title.title }))
      // Mudou em outro lugar: a lista mostra como está.
      if (status === 404 || status === 409) refresh()
    },
  })
}
