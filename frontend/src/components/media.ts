// Cor de cada tipo de mídia. As demais usam cinza: nove cores não se
// distinguiriam, então o ícone diz qual é.
const COLORS: Record<string, string> = {
  movie: 'var(--color-film)',
  tv: 'var(--color-series)',
  anime: 'var(--color-anime)',
  game: 'var(--color-game)',
}

export function mediaColor(type: string): string {
  return COLORS[type] ?? 'var(--color-other)'
}
