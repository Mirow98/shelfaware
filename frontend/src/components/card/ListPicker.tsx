import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../api/client'
import type { components } from '../../api/schema'
import { useNotify } from '../../app/notify'
import { SessionExpired, unwrap } from '../../app/session'
import { ListForm } from '../lists/ListForm'
import type { Title } from '../title'
import { MultiChoice } from '../ui/MultiChoice'

type List = components['schemas']['List']

export function ListPicker({ title }: { title: Title }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const client = useQueryClient()
  const key = ['lists', title.id]
  const [creating, setCreating] = useState(false)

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
    onSuccess: (_, list) => {
      notify(t(list.has_item ? 'card.listRemoved' : 'card.listAdded', { list: list.name }))
      // A tela "Listas" e a lista aberta contam os títulos dela.
      void client.invalidateQueries({ queryKey: ['lists', 'index'] })
      void client.invalidateQueries({ queryKey: ['lists', 'one'] })
    },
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
      {lists.data?.length === 0 && <p className="text-sm text-quiet">{t('card.noLists')}</p>}
      {!!lists.data?.length && (
        <MultiChoice
          label={t('card.lists')}
          button={t('choice.lists')}
          options={lists.data.map((list) => ({ key: String(list.id), label: list.name, chosen: list.has_item }))}
          onToggle={(key) => toggle.mutate(lists.data.find((list) => String(list.id) === key)!)}
        />
      )}
      {lists.data && (
        <button type="button" onClick={() => setCreating(true)} className="flex h-11 items-center gap-2 self-start rounded-full px-4 text-sm font-semibold ring-1 ring-quiet ring-inset hover:bg-selected md:h-9">
          <Plus size={15} aria-hidden="true" />
          {t('card.newListWith')}
        </button>
      )}
      {creating && (
        <ListForm seed={{ items: [title.id] }} onClose={() => setCreating(false)} />
      )}
    </section>
  )
}
