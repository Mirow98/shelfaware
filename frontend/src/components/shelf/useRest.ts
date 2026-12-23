import { useEffect, useRef, type MouseEvent } from 'react'

const WAIT = 220
const STILL = 6

/**
 * Só abre quando o ponteiro para sobre um livro: passar por cima deles a
 * caminho de outra coisa não troca nada.
 */
export function useRest(open: (id: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const at = useRef<{ id: number; x: number; y: number } | null>(null)

  const cancel = () => {
    clearTimeout(timer.current)
    at.current = null
  }
  const move = (id: number, event: MouseEvent) => {
    const { clientX: x, clientY: y } = event
    const last = at.current
    if (last?.id === id && Math.hypot(x - last.x, y - last.y) < STILL) return
    cancel()
    at.current = { id, x, y }
    timer.current = setTimeout(() => open(id), WAIT)
  }

  useEffect(() => cancel, [])
  return { move, cancel }
}
