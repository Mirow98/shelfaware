import { createContext, useContext } from 'react'

/** Um botão no próprio aviso, como "Desfazer". */
export type NoticeAction = { label: string; run: () => void }

export const NotifyContext = createContext<(message: string, action?: NoticeAction) => void>(() => {})

/** Mostra um aviso curto. */
export const useNotify = () => useContext(NotifyContext)
