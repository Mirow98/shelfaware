// Os serviços que o Yamtrack importa: o nome, o ícone que ele já serve, o que
// trazem e o que se informa a cada um.
import type { TFunction } from 'i18next'
import type { Source } from '../../app/imports'
import type { Panel } from './panels'

/** Os tipos de mídia que filtram os cartões, na ordem dos botões. */
export const MEDIA = ['movie', 'tv', 'anime', 'manga', 'game', 'book'] as const
export type Media = (typeof MEDIA)[number]

/** O que cada serviço traz. */
export const PANEL_MEDIA: Record<Panel, readonly Media[]> = {
  netflix: ['movie', 'tv'],
  crunchyroll: ['anime'],
  letterboxd: ['movie'],
  steam: ['game'],
  trakt: ['movie', 'tv'],
  simkl: ['movie', 'tv', 'anime'],
  myanimelist: ['anime', 'manga'],
  anilist: ['anime', 'manga'],
  kitsu: ['anime', 'manga'],
  hltb: ['game'],
  imdb: ['movie', 'tv'],
  goodreads: ['book'],
  yamtrack: MEDIA,
}

export type Brings = 'films' | 'filmsAnime' | 'animeManga' | 'games' | 'books' | 'everything'

type Service = {
  /** Vazio quando o nome é traduzido. */
  name: string
  icon: string
  brings: Brings
  /** Importa por um nome de usuário. */
  user?: boolean
  /** Importa por um arquivo, destes tipos. */
  file?: string
  /** Importa entrando na conta, no site do serviço. */
  login?: boolean
}

export const SERVICES: Record<Source, Service> = {
  trakt: { name: 'Trakt', icon: 'img/trakt-logo.svg', brings: 'films', user: true, file: '.zip', login: true },
  simkl: { name: 'SIMKL', icon: 'img/simkl-logo.png', brings: 'filmsAnime', login: true },
  myanimelist: { name: 'MyAnimeList', icon: 'img/mal-logo.ico', brings: 'animeManga', user: true },
  anilist: { name: 'AniList', icon: 'img/anilist-logo.svg', brings: 'animeManga', user: true, login: true },
  kitsu: { name: 'Kitsu', icon: 'img/kitsu-logo.png', brings: 'animeManga', user: true },
  hltb: { name: 'HowLongToBeat', icon: 'img/hltb-logo.png', brings: 'games', file: '.csv' },
  imdb: { name: 'IMDb', icon: 'img/imdb-logo.png', brings: 'films', file: '.csv' },
  goodreads: { name: 'Goodreads', icon: 'img/logo-goodreads.svg', brings: 'books', file: '.csv' },
  yamtrack: { name: '', icon: 'favicon/android-chrome-192x192.png', brings: 'everything', file: '.csv' },
}

/** O nome de uma fonte, como a API a chama. A Steam é a importação do Yamtrack. */
export function sourceName(t: TFunction, source: string): string {
  if (source === 'yamtrack') return t('sync.grid.csv')
  if (source === 'steam') return 'Steam'
  return SERVICES[source as Source]?.name ?? source
}
