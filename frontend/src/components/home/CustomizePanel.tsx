import * as Dialog from '@radix-ui/react-dialog'
import { ChevronDown, ChevronUp, Minus, Plus, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { HomeLayout } from '../../app/home'
import { useSectionInfo } from './sectionInfo'

const ICON_BUTTON =
  'grid size-11 flex-none place-items-center rounded-lg hover:bg-selected aria-disabled:cursor-default aria-disabled:opacity-35'

type Props = {
  open: boolean
  onClose: () => void
  layout: HomeLayout
  onChange: (ids: string[]) => void
  onRestore: () => void
}

/** O painel "Personalizar": ordenar, ocultar, adicionar e restaurar. */
export function CustomizePanel({ open, onClose, layout, onChange, onRestore }: Props) {
  const { t } = useTranslation()
  const info = useSectionInfo()
  const ids = layout.sections.map((section) => section.id)
  const [said, setSaid] = useState('')
  // Ao mudar de lugar, o botão usado continua com o foco.
  const focused = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    focused.current?.focus()
    focused.current = null
  }, [layout])

  const move = (event: MouseEvent<HTMLElement>, at: number, by: number, name: string) => {
    const to = at + by
    if (to < 0 || to >= ids.length) return
    const next = [...ids]
    next.splice(to, 0, ...next.splice(at, 1))
    focused.current = event.currentTarget
    setSaid(t('home.moved', { name, position: to + 1, total: ids.length }))
    onChange(next)
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        {/* Claro: as mudanças aparecem na página, atrás. */}
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Dialog.Content
          // Usar o "Desfazer" do aviso não é sair do painel.
          onInteractOutside={(event) => (event.target as Element).closest('[data-notice]') && event.preventDefault()}
          className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[400px] flex-col gap-5 overflow-y-auto bg-panel p-4 text-ink shadow-2xl">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-xl leading-7 font-bold">{t('home.customize')}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-soft">{t('home.customizeHint')}</Dialog.Description>
            </div>
            <Dialog.Close aria-label={t('common.close')} className={ICON_BUTTON}>
              <X size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <p aria-live="polite" className="sr-only">
            {said}
          </p>

          <div>
            <h3 className="mb-2 text-[13px] font-bold text-quiet">{t('home.inUse')}</h3>
            <ol aria-label={t('home.inUse')} className="flex flex-col gap-1.5">
              {layout.sections.map((section, at) => {
                const { label, icon: Icon } = info(section)
                return (
                  <li key={section.id} className="flex items-center gap-1 rounded-[10px] bg-control py-1 pr-1 pl-3">
                    <Icon size={18} aria-hidden="true" className="flex-none" />
                    <span className="min-w-0 flex-1 truncate pl-1 text-sm font-semibold">{label}</span>
                    <button
                      type="button"
                      aria-label={t('home.up', { name: label })}
                      aria-disabled={at === 0}
                      onClick={(event) => move(event, at, -1, label)}
                      className={ICON_BUTTON}
                    >
                      <ChevronUp size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('home.down', { name: label })}
                      aria-disabled={at === ids.length - 1}
                      onClick={(event) => move(event, at, 1, label)}
                      className={ICON_BUTTON}
                    >
                      <ChevronDown size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('home.hide', { name: label })}
                      onClick={() => onChange(ids.filter((id) => id !== section.id))}
                      className={ICON_BUTTON}
                    >
                      <Minus size={18} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>

          <div>
            <h3 className="mb-2 text-[13px] font-bold text-quiet">{t('home.toAdd')}</h3>
            {layout.available.length === 0 && <p className="text-sm text-soft">{t('home.allAdded')}</p>}
            <ul aria-label={t('home.toAdd')} className="flex flex-col gap-1.5">
              {layout.available.map((section) => {
                const { label, about, icon: Icon } = info(section)
                return (
                  <li
                    key={section.id}
                    className="flex items-center gap-3 rounded-[10px] border border-dashed border-selected py-2 pr-2 pl-3"
                  >
                    <Icon size={18} aria-hidden="true" className="flex-none" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{label}</span>
                      <span className="block text-[13px] text-quiet">{about}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={t('home.addOf', { name: label })}
                      onClick={() => onChange([...ids, section.id])}
                      className="flex h-11 flex-none items-center gap-1.5 rounded-lg bg-control pr-3 pl-2.5 text-sm font-semibold hover:bg-selected"
                    >
                      <Plus size={16} aria-hidden="true" />
                      {t('home.add')}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="flex justify-between gap-2">
            <button type="button" onClick={onRestore} className="h-11 rounded-lg px-3 text-sm font-semibold text-soft hover:bg-control">
              {t('home.restore')}
            </button>
            <Dialog.Close className="h-11 rounded-lg bg-ink px-6 text-[15px] font-bold text-sidebar">
              {t('home.close')}
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
