import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../api/client'
import type { components } from '../../api/schema'
import { useNotify } from '../../app/notify'
import { SessionExpired, unwrap } from '../../app/session'
import { yamtrackUrl } from '../../app/yamtrack'
import type { Title } from '../title'
import { Chip } from '../ui/chip'

type List = components['schemas']['List']

export function ListPicker({ title }: { title: Title }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const client = useQueryClient()
  const key = ['lists', title.id]

  const lists = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(await api.GET('/api/shelfaware/v1/items/{item_id}/lists/', { params: { path: { item_id: title.id } } }))
        .results,
  })

  const mark = (id: number, has_item: boolean) =>
    client.setQueryData<List[]>(key, (all) => all?.map((list) => (list.id === id ? { ...list, has_item } : list)))

  const toggle = useMutation({
    mutationFn: async (list: List) => {
      const params = { path: { item_id: title.id, list_id: list.id } }
      const path = '/api/shelfaware/v1/items/{item_id}/lists/{list_id}/'
      const { response } = list.has_item ? await api.DELETE(path, { params }) : await api.PUT(path, { params })
      // A resposta não tem corpo: basta saber que deu certo.
      unwrap({ data: response.ok || undefined, response })
    },
    onMutate: (list) => void mark(list.id, !list.has_item),
    onSuccess: (_, list) => notify(t(list.has_item ? 'card.listRemoved' : 'card.listAdded', { list: list.name })),
    onError: (error, list) => {
      if (error instanceof SessionExpired) return
      mark(list.id, list.has_item)
      notify(t('card.saveFailed', { title: title.title }))
      // A lista pode ter sido apagada em outro lugar.
      void client.invalidateQueries({ queryKey: key })
    },
  })

  return (
    <section aria-label={t('card.lists')} className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{t('card.lists')}</h3>
      {lists.isPending && <p className="text-sm text-quiet">{t('common.loading')}</p>}
      {lists.isError && <p className="text-sm text-quiet">{t('card.listsFailed')}</p>}
      {lists.data?.length === 0 && (
        <p className="text-sm text-quiet">
          {t('card.noLists')}{' '}
          <a href={yamtrackUrl('/lists')} className="font-semibold text-ink underline">
            {t('card.createList')}
          </a>
        </p>
      )}
      {!!lists.data?.length && (
        <div role="group" aria-label={t('card.lists')} className="flex flex-wrap gap-2">
          {lists.data.map((list) => {
            const Icon = list.has_item ? Check : Plus
            return (
              <Chip key={list.id} on={list.has_item} onClick={() => toggle.mutate(list)}>
                <Icon size={15} aria-hidden="true" />
                {list.name}
              </Chip>
            )
          })}
        </div>
      )}
    </section>
  )
}
