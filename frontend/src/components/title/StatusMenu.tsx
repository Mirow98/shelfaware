import { ChevronDown, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRemoveTitle } from '../../app/recording'
import { STATUSES, type Status } from '../../routes/library-search'
import { RemoveConfirm } from '../RemoveConfirm'
import type { Title } from '../title'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuSeparator, MenuTrigger } from '../ui/menu'
import { STATUS_ICONS } from './statusIcons'
import { useAskWhen } from './useAskWhen'
import { StatusIcon } from './StatusIcon'

type Props = { title: Title; saving: boolean; onChange: (status: Status, date?: string | null) => void }

/** O status atual, que se troca num menu. */
export function StatusMenu({ title, saving, onChange }: Props) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const remove = useRemoveTitle()
  const { ask, dialog } = useAskWhen()
  const trigger = useRef<HTMLButtonElement>(null)
  const Icon = STATUS_ICONS[title.status]

  const choose = (status: string) => {
    if (saving || status === title.status) return
    // Concluir uma série marca todos os episódios lançados: pede confirmação.
    if (status === 'Completed' && title.media_type === 'tv') return setConfirming(true)
    if (status === 'Completed') {
      return ask(
        { heading: title.title, question: t('when.question'), run: (date) => onChange('Completed', date) },
        trigger,
      )
    }
    onChange(status as Status)
  }

  return (
    <>
      <MenuRoot>
        <MenuTrigger
          ref={trigger}
          aria-label={`${t('card.status')}: ${t(`status.${title.status}`, { context: title.media_type })}`}
          aria-busy={saving}
          className="flex h-12 w-full items-center gap-3 rounded-lg bg-white/10 px-4 font-semibold hover:bg-white/15"
        >
          <Icon size={18} aria-hidden="true" />
          <span className="flex-1 text-left">{saving ? t('card.saving') : t(`status.${title.status}`, { context: title.media_type })}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuContent>
          <MenuRadioGroup value={title.status} onValueChange={choose}>
            {STATUSES.map((status) => (
              <MenuRadioItem key={status} value={status}>
                <StatusIcon status={status} />
                {t(`status.${status}`, { context: title.media_type })}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem onSelect={() => setRemoving(true)}>
            <Trash2 size={16} aria-hidden="true" />
            {t('remove.action')}
          </MenuItem>
        </MenuContent>
      </MenuRoot>
      {dialog}
      <RemoveConfirm title={title.title} open={removing} onClose={() => setRemoving(false)} onConfirm={() => remove.mutate(title)} />
      <DialogRoot open={confirming} onOpenChange={setConfirming}>
        <DialogPanel title={title.title} description={t('card.completeSeries')} closeLabel={t('common.close')}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                onChange('Completed')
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
