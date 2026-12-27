// Uma música entre os outros títulos: com "Todas as mídias" ela anda pelas
// mesmas fileiras, e o resto do app precisa distingui-la.
import type { components } from '../../api/schema'
import type { Title } from '../title'

export type PlacedSong = components['schemas']['PlacedSong']

/** O id é negativo para não bater com o de um título. */
export type SongItem = PlacedSong & { id: number; media_type: 'music'; colors: null; group?: undefined }

export type Shelved = Title | SongItem

export const isSong = (item: { media_type: string }): item is SongItem => item.media_type === 'music'

/** Os itens de várias páginas em fila: o lugar de cada música é o da sua página. */
export function mergedPages(pages: { results: Title[]; songs?: PlacedSong[] }[]): Shelved[] {
  return pages.reduce<Shelved[]>((before, page) => before.concat(merged(page.results, page.songs, before.length)), [])
}

/** Põe cada música no lugar que o servidor deu a ela na página. */
export function merged(titles: Title[], songs: PlacedSong[] | undefined, offset = 0): Shelved[] {
  if (!songs?.length) return titles
  const places = new Map(songs.map((song) => [song.at, song]))
  const rest = [...titles]
  return Array.from({ length: titles.length + songs.length }, (_, at): Shelved => {
    const song = places.get(at)
    return song ? { ...song, id: -(offset + at + 1), media_type: 'music', colors: null } : rest.shift()!
  })
}

/** 222000 → "3:42". */
export function formatLength(milliseconds: number | null): string {
  if (!milliseconds) return '–'
  const seconds = Math.round(milliseconds / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Uma música dura minutos: ninguém a pausa nem a larga. */
export const SONG_STATUSES: components['schemas']['Song']['status'][] = ['Planning', 'Completed']
