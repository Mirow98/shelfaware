/** Os painéis da grade; qual está aberto fica no endereço (`?service=`). */
export const PANELS = [
  'netflix',
  'crunchyroll',
  'letterboxd',
  'steam',
  'trakt',
  'simkl',
  'myanimelist',
  'anilist',
  'kitsu',
  'hltb',
  'imdb',
  'goodreads',
  'yamtrack',
] as const
export type Panel = (typeof PANELS)[number]

/** As abas que o endereço sabe abrir (`?tab=`). */
export const PANEL_TABS = ['import', 'export'] as const
export type PanelTab = (typeof PANEL_TABS)[number]

/** Como terminou um login, na volta do serviço. */
export const LOGIN_OUTCOMES = ['queued', 'scheduled', 'failed', 'duplicate'] as const
export type LoginOutcome = (typeof LOGIN_OUTCOMES)[number]
