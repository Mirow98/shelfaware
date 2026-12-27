import { useState, type ReactNode } from 'react'
import { useAskWhen } from '../components/title/useAskWhen'
import { AskWhenContext } from './askWhen'

export function AskWhenProvider({ children }: { children: ReactNode }) {
  const { ask, dialog } = useAskWhen()
  // Só usa o que não muda entre um desenho e outro: guardada, as páginas não redesenham.
  const [stable] = useState(() => ask)
  return (
    <AskWhenContext.Provider value={stable}>
      {children}
      {dialog}
    </AskWhenContext.Provider>
  )
}
