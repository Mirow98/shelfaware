import type { CSSProperties } from 'react'
import { COVER_PADDING } from './layout'

/** Frente da tábua. */
const PLANK = 14
/** As duas linhas de texto sob a capa. */
const LABEL = 51
/** Tudo o que fica abaixo do que está em pé na estante. */
export const FOOT = PLANK + LABEL
// Espaço acima das capas, também para o livro escolhido subir.
const HEAD = 32

export function coverHeight(coverWidth: number): number {
  return Math.round((coverWidth - 2 * COVER_PADDING) * 1.5)
}

/** Altura da fileira: igual com qualquer mídia, para nada abaixo se mexer. */
export function rowHeight(coverWidth: number): number {
  return HEAD + coverHeight(coverWidth) + FOOT
}

const solid = (color: string) => `linear-gradient(${color}, ${color})`
const layer = (image: string, position: string, size: string) => `${image} ${position} / ${size} no-repeat`

/**
 * O móvel: fundo recuado, laterais e uma tábua com espessura, que atravessa a
 * estante inteira, também onde não há nada em cima. A primeira camada fica na
 * frente.
 */
export function rowStyle(height: number): CSSProperties {
  const wall = `calc(100% - ${FOOT}px)`
  const side = `8px calc(100% - ${LABEL}px)`
  return {
    height,
    borderRadius: '10px 10px 0 0',
    background: [
      // quina iluminada e frente da tábua
      layer(solid('var(--color-shelf-edge)'), `left bottom ${LABEL + PLANK - 2}px`, '100% 2px'),
      layer(solid('var(--color-shelf-side)'), 'left top', '100% 8px'),
      layer(solid('var(--color-shelf-side)'), 'left top', side),
      layer(solid('var(--color-shelf-side)'), 'right top', side),
      layer('linear-gradient(var(--color-shelf-front), var(--color-shelf-side))', `left bottom ${LABEL}px`, `100% ${PLANK}px`),
      // sombra que a tábua joga para baixo
      layer('linear-gradient(rgb(0 0 0 / 0.5), transparent)', `left bottom ${LABEL - 10}px`, '100% 10px'),
      // tampo visto de cima, por trás do que está apoiado nele
      layer('linear-gradient(transparent, var(--color-shelf-side))', `left bottom ${FOOT}px`, '100% 12px'),
      // sombra no alto e o fundo
      layer('linear-gradient(rgb(0 0 0 / 0.6), transparent 36px)', 'left top', `100% ${wall}`),
      layer(solid('var(--color-shelf-back)'), 'left top', `100% ${wall}`),
    ].join(', '),
  }
}
