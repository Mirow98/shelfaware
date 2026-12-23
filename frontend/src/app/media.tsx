import { createContext, useContext, useState, type ReactNode } from 'react'
import { useMe } from './session'
import { readStored, writeStored } from './storage'

type MediaChoice = { media: string; setMedia: (media: string) => void }

const Context = createContext<MediaChoice>({ media: 'all', setMedia: () => {} })

/** A mídia escolhida no topo vale para o app inteiro e sobrevive ao reload. */
export function MediaProvider({ children }: { children: ReactNode }) {
  const me = useMe()
  const [chosen, setChosen] = useState(() => readStored('media') ?? 'all')
  // Uma mídia desativada depois nas preferências volta para "Todas".
  const media = me.media_types.includes(chosen) ? chosen : 'all'
  const setMedia = (next: string) => {
    writeStored('media', next)
    setChosen(next)
  }
  return <Context value={{ media, setMedia }}>{children}</Context>
}

export function useMedia(): MediaChoice {
  return useContext(Context)
}
