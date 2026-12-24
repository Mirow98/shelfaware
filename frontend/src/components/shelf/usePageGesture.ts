// A prateleira com páginas não rola: arrastar de lado, o gesto do touchpad e
// Shift com a roda viram uma página por movimento.
import { useEffect, useRef } from 'react'
import { swallowClick } from '../../app/swallowClick'

/** O quanto o mouse precisa andar para virar a página. */
const DRAG = 50
/** Sem novos eventos por este tempo, o gesto acabou. */
const QUIET = 250

export function usePageGesture(turn: (by: 1 | -1) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef(turn)
  useEffect(() => {
    latest.current = turn
  })

  useEffect(() => {
    const row = ref.current
    if (!row) return
    let turned = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const wheel = (event: WheelEvent) => {
      // Com Shift, há navegadores que ainda dizem o movimento na vertical.
      const sideways = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX
      // A roda comum é da página.
      if (!sideways || (!event.shiftKey && Math.abs(sideways) <= Math.abs(event.deltaY))) return
      event.preventDefault()
      clearTimeout(timer)
      timer = setTimeout(() => (turned = false), QUIET)
      if (turned || Math.abs(sideways) < 4) return
      turned = true
      latest.current(sideways > 0 ? 1 : -1)
    }

    const press = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return
      const from = event.clientX
      let done = false
      const move = (next: PointerEvent) => {
        const by = next.clientX - from
        if (done || Math.abs(by) < DRAG) return
        done = true
        latest.current(by < 0 ? 1 : -1)
      }
      const still = (next: Event) => next.preventDefault()
      const release = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', release)
        window.removeEventListener('pointercancel', release)
        window.removeEventListener('dragstart', still)
        if (done) swallowClick()
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', release)
      window.addEventListener('pointercancel', release)
      window.addEventListener('dragstart', still)
    }

    row.addEventListener('wheel', wheel, { passive: false })
    row.addEventListener('pointerdown', press)
    return () => {
      clearTimeout(timer)
      row.removeEventListener('wheel', wheel)
      row.removeEventListener('pointerdown', press)
    }
  }, [])

  return ref
}
