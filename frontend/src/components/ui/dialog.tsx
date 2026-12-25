// Painel por cima da tela: o Radix prende o foco, fecha com Esc e devolve o foco.
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { keepOpenForNotice } from '../../app/notify'
import { keepOpenForDraft } from './draft'

export const DialogRoot = Dialog.Root
export const DialogTrigger = Dialog.Trigger

type Props = {
  title: string
  description: ReactNode
  closeLabel: string
  wide?: boolean
  /** Quase a tela toda: para imagens e vídeos. */
  huge?: boolean
  /** No celular, desce de cima em vez de subir: para quem tem campo de texto. */
  top?: boolean
  onOpenAutoFocus?: (event: Event) => void
  /** Para quem abre sem `DialogTrigger`: devolver o foco. */
  onCloseAutoFocus?: (event: Event) => void
  children: ReactNode
}

/** No celular sobe de baixo; em telas largas fica no meio. */
export function DialogPanel({ title, description, closeLabel, wide, huge, top, onOpenAutoFocus, onCloseAutoFocus, children }: Props) {
  const edge = top ? 'top-0 rounded-b-2xl md:bottom-auto' : 'bottom-0 rounded-t-2xl md:bottom-auto'
  return (
    <Dialog.Portal>
      {/* Na mesma camada do painel: uma confirmação aberta por cima escurece o de baixo. */}
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
      <Dialog.Content
        data-panel
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        onInteractOutside={keepOpenForNotice}
        onEscapeKeyDown={keepOpenForDraft}
        className={`fixed inset-x-0 ${edge} z-50 flex max-h-[85dvh] flex-col gap-5 overflow-y-auto bg-panel p-5 text-ink shadow-2xl md:inset-x-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl ${huge ? 'md:w-[min(76rem,calc(100vw-2rem))]' : wide ? 'md:w-[min(47.5rem,calc(100vw-2rem))]' : 'md:w-[26rem]'}`}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <Dialog.Title className="text-lg leading-6 font-bold break-words">{title}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-quiet">{description}</Dialog.Description>
          </div>
          <Dialog.Close
            aria-label={closeLabel}
            className="grid size-11 flex-none place-items-center rounded-full hover:bg-control"
          >
            <X size={20} aria-hidden="true" />
          </Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  )
}
