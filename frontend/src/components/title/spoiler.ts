// A imagem de um episódio ainda não visto fica borrada até a pessoa pedir (spec 0032).
import { useState } from 'react'

/** Vai na imagem borrada; quem a envolve corta o que sobra. */
export const BLUR = 'scale-110 blur-xl'

export function useSpoiler(hidden: boolean) {
  const [shown, setShown] = useState(false)
  return { blurred: hidden && !shown, reveal: () => setShown(true) }
}
