import { useCallback, useState } from 'react'

/**
 * Quantas linhas inteiras cabem no elemento, acompanhando o tamanho dele. Para
 * cortar um texto com reticências no lugar de cortar uma linha ao meio.
 */
export function useFittingLines(most: number): [(node: HTMLElement | null) => void, number] {
  const [lines, setLines] = useState(most)
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return
      const measure = () => {
        const line = parseFloat(getComputedStyle(node).lineHeight)
        // Sem medida, como nos testes, fica o máximo.
        if (line && node.clientHeight) setLines(Math.min(most, Math.floor(node.clientHeight / line)))
      }
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(node)
      return () => observer.disconnect()
    },
    [most],
  )
  return [ref, lines]
}
