// Arrastar com o mouse qualquer fileira que rola de lado. O gesto do touchpad e
// Shift com a roda o navegador já faz sozinho, e a roda comum segue com a página.
import { useEffect } from 'react'
import { swallowClick } from './swallowClick'

/** Menos que isto é um clique com a mão trêmula. */
const MIN = 5

function rowAround(target: Element): HTMLElement | null {
  for (let node: Element | null = target; node && node !== document.body; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return node as HTMLElement
  }
  return null
}

function press(event: PointerEvent) {
  // No toque a fileira já anda; quem tratou o aperto (as estrelas) fica com ele.
  if (event.pointerType !== 'mouse' || event.button !== 0 || event.defaultPrevented) return
  const target = event.target as Element
  if (target.closest('input, textarea, select, [role=slider]')) return
  const row = rowAround(target)
  if (!row) return

  const from = event.clientX
  const start = row.scrollLeft
  let dragged = false
  const move = (next: PointerEvent) => {
    const by = next.clientX - from
    if (!dragged && Math.abs(by) < MIN) return
    if (!dragged) {
      dragged = true
      row.style.scrollSnapType = 'none'
      document.body.style.userSelect = 'none'
      window.getSelection()?.removeAllRanges()
    }
    row.scrollLeft = start - by
  }
  // O navegador não leva o link ou a imagem embora junto com o mouse.
  const still = (next: Event) => next.preventDefault()
  const release = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', release)
    window.removeEventListener('pointercancel', release)
    window.removeEventListener('dragstart', still)
    if (!dragged) return
    row.style.scrollSnapType = ''
    document.body.style.userSelect = ''
    swallowClick()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  window.addEventListener('dragstart', still)
}

export function useDragScroll() {
  useEffect(() => {
    document.addEventListener('pointerdown', press)
    return () => document.removeEventListener('pointerdown', press)
  }, [])
}
