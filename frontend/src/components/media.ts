// Cor de cada tipo de mídia. As demais usam cinza: nove cores não se
// distinguiriam, então o ícone diz qual é.
const COLORS: Record<string, string> = {
  movie: 'var(--color-film)',
  tv: 'var(--color-series)',
  anime: 'var(--color-anime)',
  game: 'var(--color-game)',
  music: 'var(--color-music)',
  season: 'var(--color-series)',
  episode: 'var(--color-series)',
}

export function mediaColor(type: string): string {
  return COLORS[type] ?? 'var(--color-other)'
}

/** As cores tiradas da capa; enquanto o servidor não a leu, vale a da mídia. */
export function coverColors(title: { media_type: string; colors: Colors | null }): Colors {
  const color = mediaColor(title.media_type)
  return (
    title.colors ?? {
      background: `color-mix(in srgb, ${color} 32%, var(--color-sidebar))`,
      accent: color,
      text: 'var(--color-ink)',
    }
  )
}

type Colors = { background: string; accent: string; text: string }
