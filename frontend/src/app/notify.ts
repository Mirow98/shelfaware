import { createContext, useContext } from 'react'

export const NotifyContext = createContext<(message: string) => void>(() => {})

/** Mostra um aviso curto. */
export const useNotify = () => useContext(NotifyContext)
