// A cor do destaque vem da capa. Capa clara daria um bloco que ofusca o resto
// da tela: ela é escurecida até a letra clara se ler bem.
const DEEP = [23, 25, 30] // --color-sidebar
const BRIGHTEST = 0.12

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((value) => {
    const part = value / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** "#f9c936" → o mesmo tom, escuro. O que não for hexadecimal passa como veio. */
export function deepColor(color: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color
  let rgb = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  while (luminance(rgb) > BRIGHTEST) rgb = rgb.map((value, i) => Math.round(value + (DEEP[i] - value) * 0.1))
  return `rgb(${rgb.join(' ')})`
}
