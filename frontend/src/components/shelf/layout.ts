// Quantas capas e quantos livros cabem na estante, sem depender do navegador.
// Os números vêm do mock (docs/shelfaware/mock).

export const COVER_MIN = 150
export const COVER_MAX = 200
export const BOOK = 52
export const ARROWS = 72
/** A coluna do menu de mídia e o espaço até a fileira. */
export const MENU_COLUMN = 116
/** Margem de cada lado da capa dentro da sua vaga. */
export const COVER_PADDING = 9

// Abaixo disto uma capa não se lê: vale mais mostrar uma só.
const COVER_FLOOR = 120

export type ShelfLayout = {
  paged: boolean
  page: number
  pages: number
  /** Primeiro título da página. */
  start: number
  /** Títulos que avançam a cada página: os mostrados como capa. */
  perPage: number
  covers: number
  books: number
  coverWidth: number
}

/**
 * `first` é o título que deve continuar à vista: ao mudar a largura, a página
 * é recalculada a partir dele. `cover` impõe o tamanho da capa: a largura que
 * sobra vira mais capas e livros.
 */
export function layoutShelf(width: number, total: number, first: number, cover?: number): ShelfLayout {
  const usable = width - ARROWS

  // O tamanho da capa depende só da largura, para não mudar ao trocar de mídia.
  let perPage = Math.floor((usable - COVER_MIN) / (COVER_MIN + BOOK))
  if (perPage < 2) perPage = (usable - 2 * BOOK) / 3 >= COVER_FLOOR ? 2 : 1
  let coverWidth = Math.min(COVER_MAX, Math.floor((usable - perPage * BOOK) / (perPage + 1)))
  if (cover !== undefined) {
    coverWidth = cover
    perPage = Math.max(1, Math.floor((usable - cover) / (cover + BOOK)))
  }

  if (total * coverWidth <= width) {
    return { paged: false, page: 0, pages: 1, start: 0, perPage: total, covers: total, books: 0, coverWidth }
  }

  const pages = Math.ceil(total / perPage)
  const page = Math.min(Math.max(0, Math.floor(first / perPage)), pages - 1)
  const start = page * perPage
  const covers = Math.min(perPage, total - start)
  const books = Math.max(0, Math.min(perPage, total - start - perPage))
  return { paged: true, page, pages, start, perPage, covers, books, coverWidth }
}

/** Largura das laterais do móvel, de cada lado. */
export const SIDE = 8
const GRID_COVER = 170

/** A grade da Biblioteca: fileiras só de capas, sem livros nem páginas. */
export function layoutGrid(width: number): { columns: number; coverWidth: number } {
  const inner = width - 2 * SIDE
  const columns = Math.max(2, Math.floor(inner / GRID_COVER))
  return { columns, coverWidth: Math.min(COVER_MAX, Math.floor(inner / columns)) }
}
