// Toda marcação de "visto" pergunta a data, do mesmo jeito em qualquer tela.
import { useContext, useRef, useState, type RefObject } from 'react'
import { MeContext } from '../../app/session'
import { WhenDialog } from './WhenDialog'

export type Ask = {
  heading: string
  question: string
  run: (date: string | null) => void
}

export function useAskWhen() {
  const time = useContext(MeContext)?.track_time ?? true
  const [asked, setAsked] = useState<Ask | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  /** `from` diz para onde o foco volta quando quem chamou é um item de menu. */
  const ask = (next: Ask, from?: RefObject<HTMLElement | null>) => {
    opener.current = from?.current ?? (document.activeElement as HTMLElement | null)
    setAsked(next)
  }

  const dialog = asked && (
    <WhenDialog
      heading={asked.heading}
      question={asked.question}
      time={time}
      onConfirm={asked.run}
      onClose={() => setAsked(null)}
      returnTo={opener}
    />
  )

  return { ask, dialog }
}
