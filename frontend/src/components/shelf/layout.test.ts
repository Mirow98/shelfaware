import { ARROWS, BOOK, COVER_MIN, layoutGrid, layoutShelf, SIDE } from './layout'

// Largura útil da estante em janelas de 1024, 1440 e 1920, sem e com o menu.
const WIDTHS = [736, 1152, 1632, 620, 1036, 1516]

const rowWidth = (l: ReturnType<typeof layoutShelf>) =>
  l.paged ? ARROWS + (l.perPage + 1) * l.coverWidth + l.perPage * BOOK : l.covers * l.coverWidth

describe('shelf layout', () => {
  it.each(WIDTHS)('fits one row at %i px', (width) => {
    for (const total of [1, 3, 5, 8, 40]) {
      expect(rowWidth(layoutShelf(width, total, 0))).toBeLessThanOrEqual(width)
    }
  })

  it('shows more covers as the window grows', () => {
    const covers = [736, 1152, 1632].map((width) => layoutShelf(width, 40, 0).covers)

    expect(covers).toEqual([...covers].sort((a, b) => a - b))
    expect(covers.at(-1)).toBeGreaterThan(covers[0])
  })

  it.each(WIDTHS.filter((w) => w >= 736))('keeps covers readable at %i px', (width) => {
    expect(layoutShelf(width, 40, 0).coverWidth).toBeGreaterThanOrEqual(COVER_MIN)
  })

  it('has no books or pages when everything fits', () => {
    expect(layoutShelf(1036, 4, 0)).toMatchObject({ paged: false, covers: 4, books: 0 })
  })

  it('turns only what does not fit into books', () => {
    expect(layoutShelf(1036, 40, 0)).toMatchObject({ paged: true, covers: 4, books: 4, page: 0, pages: 10 })
  })

  it('has no books on the last page', () => {
    expect(layoutShelf(1036, 10, 8)).toMatchObject({ page: 2, pages: 3, start: 8, covers: 2, books: 0 })
  })

  it('keeps the cover size whatever the number of titles', () => {
    expect(layoutShelf(1036, 2, 0).coverWidth).toBe(layoutShelf(1036, 40, 0).coverWidth)
  })

  it('keeps the first visible title visible after resizing', () => {
    for (const width of WIDTHS) {
      const { start, covers } = layoutShelf(width, 40, 12)
      expect(start).toBeLessThanOrEqual(12)
      expect(start + covers).toBeGreaterThan(12)
    }
  })

  it('shows a single cover on the narrowest desktop shelf', () => {
    const layout = layoutShelf(364, 40, 0)

    expect(layout).toMatchObject({ covers: 1, books: 1 })
    expect(rowWidth(layout)).toBeLessThanOrEqual(364)
  })
})

describe('library grid', () => {
  it.each([320, 366, 736, 1152, 1632])('fits its covers inside %i px', (width) => {
    const { columns, coverWidth } = layoutGrid(width)

    expect(columns).toBeGreaterThanOrEqual(2)
    expect(columns * coverWidth + 2 * SIDE).toBeLessThanOrEqual(width)
  })

  it('has more covers per row as the window grows', () => {
    expect(layoutGrid(1152).columns).toBeGreaterThan(layoutGrid(736).columns)
  })
})
