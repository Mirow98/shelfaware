/** Os painéis da grade; qual está aberto fica no endereço (`?service=`). */
export const PANELS = [
  'netflix',
  'steam',
  'trakt',
  'myanimelist',
  'anilist',
  'kitsu',
  'hltb',
  'imdb',
  'goodreads',
  'yamtrack',
] as const
export type Panel = (typeof PANELS)[number]
