import { createContext, useContext, useState, type ReactNode } from 'react'
import { useMe } from './session'
import { readStored, writeStored } from './storage'

type MediaChoice = {
  /** A mídia que as telas filtram: com "Músicas" no topo, quem não a conhece vê tudo. */
  media: string
  /** A que está escolhida no topo. */
  chosen: string
  setMedia: (media: string) => void
}

/** Música não é um tipo de mídia do Yamtrack: tem telas próprias. */
export const MUSIC = 'music'

const Context = createContext<MediaChoice>({ media: 'all', chosen: 'all', setMedia: () => {} })

/** A mídia escolhida no topo vale para o app inteiro e sobrevive ao reload. */
export function MediaProvider({ children }: { children: ReactNode }) {
  const me = useMe()
  const [stored, setStored] = useState(() => readStored('media') ?? 'all')
  // Uma mídia desativada depois nas preferências volta para "Todas".
  const chosen = me.media_types.includes(stored) || (stored === MUSIC && me.music) ? stored : 'all'
  const media = chosen === MUSIC ? 'all' : chosen
  const setMedia = (next: string) => {
    writeStored('media', next)
    setStored(next)
  }
  return <Context value={{ media, chosen, setMedia }}>{children}</Context>
}

export function useMedia(): MediaChoice {
  return useContext(Context)
}
