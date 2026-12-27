import { createContext, useContext } from 'react'

/** Um botão no próprio aviso, como "Desfazer". */
export type NoticeAction = { label: string; run: () => void }

/** `other` é um segundo botão, para corrigir em vez de desfazer: "Mudar data". */
export type Notify = (message: string, action?: NoticeAction, other?: NoticeAction) => void

export const NotifyContext = createContext<Notify>(() => {})

/** Mostra um aviso curto. */
export const useNotify = () => useContext(NotifyContext)

/** Usar o aviso, para desfazer ou fechá-lo, não é sair do painel aberto. */
export function keepOpenForNotice(event: Event) {
  if ((event.target as Element).closest('[data-notice]')) event.preventDefault()
}
