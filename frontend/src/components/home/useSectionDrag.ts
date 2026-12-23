import { useEffect, useRef, useState, type PointerEvent } from 'react'

// Perto das bordas a página rola sozinha, senão não se arrasta para longe.
const EDGE = 90
const SPEED = 14

export type Drag = { id: string; to: number }

/**
 * Arrastar uma seção para outra posição, com mouse, caneta ou dedo. `to` é o
 * lugar que ela tomaria. Esc desiste.
 */
export function useSectionDrag(ids: string[], onMove: (id: string, to: number) => void) {
  const nodes = useRef(new Map<string, HTMLElement>())
  const [drag, setDrag] = useState<Drag | null>(null)
  // Os ouvintes são postos uma vez por arrasto e leem sempre o estado de agora.
  const latest = useRef({ ids, onMove, drag })
  useEffect(() => {
    latest.current = { ids, onMove, drag }
  })

  const grab = (id: string) => (event: PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    const to = ids.indexOf(id)
    setDrag({ id, to })
    latest.current.drag = { id, to }
  }

  const dragging = drag?.id
  useEffect(() => {
    if (!dragging) return
    let y: number | null = null

    const aim = () => {
      if (y === null) return
      const above = latest.current.ids.filter((id) => {
        const node = id !== dragging && nodes.current.get(id)
        if (!node) return false
        const box = node.getBoundingClientRect()
        return box.top + box.height / 2 < y!
      })
      const next = { id: dragging, to: above.length }
      // Já vale para quem soltar antes de a tela redesenhar.
      latest.current.drag = next
      setDrag(next)
    }
    let frame = requestAnimationFrame(function scroll() {
      const by = y === null ? 0 : y < EDGE ? -SPEED : y > window.innerHeight - EDGE ? SPEED : 0
      if (by) {
        window.scrollBy(0, by)
        aim()
      }
      frame = requestAnimationFrame(scroll)
    })

    const move = (event: globalThis.PointerEvent) => {
      y = event.clientY
      aim()
    }
    const drop = () => {
      const { drag, onMove } = latest.current
      if (drag) onMove(drag.id, drag.to)
      setDrag(null)
    }
    const cancel = () => setDrag(null)
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && cancel()

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape)
    }
  }, [dragging])

  const node = (id: string) => (element: HTMLElement | null) => {
    if (element) nodes.current.set(id, element)
    return () => void nodes.current.delete(id)
  }

  return { drag, grab, node }
}
