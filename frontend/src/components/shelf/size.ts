import type { CSSProperties } from 'react'
import { COVER_PADDING } from './layout'

/** Tábua mais as duas linhas de texto sob a capa. */
export const FOOT = 57
// Espaço para o livro escolhido subir.
const HEAD = 24

export function coverHeight(coverWidth: number): number {
  return Math.round((coverWidth - 2 * COVER_PADDING) * 1.5)
}

/** Altura da fileira: igual com qualquer mídia, para nada abaixo se mexer. */
export function rowHeight(coverWidth: number): number {
  return HEAD + coverHeight(coverWidth) + FOOT
}

/** A tábua atravessa a estante inteira, também onde não há nada em cima. */
export function rowStyle(height: number): CSSProperties {
  return {
    height,
    background: 'linear-gradient(var(--color-board), var(--color-board)) left bottom 51px / 100% 6px no-repeat',
  }
}
