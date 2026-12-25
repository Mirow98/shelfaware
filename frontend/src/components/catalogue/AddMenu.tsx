import { Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdd, type Addable } from '../../app/catalogue'
import { STATUSES, type Status } from '../../routes/library-search'
import { useAskWhen } from '../title/useAskWhen'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuTrigger } from '../ui/menu'
import { StatusIcon } from '../title/StatusIcon'

// "Na fila" primeiro: é o que mais se faz com um título que se acabou de achar.
const FIRST: Status[] = ['Planning', 'Owned', 'Wanted']
const ADD_AS: Status[] = [...FIRST, ...STATUSES.filter((status) => !FIRST.includes(status))]

/** O botão que põe um título do catálogo na biblioteca, com o status escolhido. */
export function AddMenu({ result, className }: { result: Addable; className: string }) {
  const { t } = useTranslation()
  const add = useAdd()
  const [confirming, setConfirming] = useState(false)
  const { ask, dialog } = useAskWhen()
  const trigger = useRef<HTMLButtonElement>(null)

  const choose = (status: Status) => {
    // Acrescentar uma série como concluída marca todos os episódios lançados.
    if (status === 'Completed' && result.media_type === 'tv') return setConfirming(true)
    if (status === 'Completed') {
      return ask(
        { heading: result.title, question: t('when.question'), run: (date) => add.mutate({ result, status, date }) },
        trigger,
      )
    }
    add.mutate({ result, status })
  }

  return (
    <>
      <MenuRoot>
        <MenuTrigger
          ref={trigger}
          aria-label={t('online.addOf', { title: result.title })}
          disabled={add.isPending}
          className={className}
        >
          <Plus size={17} aria-hidden="true" />
          {t(add.isPending ? 'card.saving' : 'online.add')}
        </MenuTrigger>
        <MenuContent>
          <MenuLabel>{t('online.addAs')}</MenuLabel>
          {ADD_AS.map((status) => (
            <MenuItem key={status} onSelect={() => choose(status)}>
              <StatusIcon status={status} />
              {t(`status.${status}`, { context: result.media_type })}
            </MenuItem>
          ))}
        </MenuContent>
      </MenuRoot>
      {dialog}
      <DialogRoot open={confirming} onOpenChange={setConfirming}>
        <DialogPanel title={result.title} description={t('card.completeSeries')} closeLabel={t('common.close')}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                add.mutate({ result, status: 'Completed' })
              }}
              className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
            >
              {t('card.completeConfirm')}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="h-11 rounded-lg bg-control px-4 text-sm font-semibold">
              {t('common.cancel')}
            </button>
          </div>
        </DialogPanel>
      </DialogRoot>
    </>
  )
}
