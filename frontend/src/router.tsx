import { createRootRoute, createRoute, createRouter, Outlet, redirect, type RouterHistory } from '@tanstack/react-router'
import { AskWhenProvider } from './app/AskWhenProvider'
import { NoticeProvider } from './app/notices'
import { ALL_SECTIONS, CALENDAR, DASHBOARD, DISCOVER, HOME, LIBRARY, LISTS, SEARCH, SYNC } from './app/sections'
import { SessionGate } from './app/SessionGate'
import { Shell } from './app/Shell'
import { CalendarPage } from './routes/calendar'
import { parseCalendarSearch } from './routes/calendar-search'
import { DashboardPage } from './routes/dashboard'
import { parseDashboardSearch } from './routes/dashboard-search'
import { DiscoverPage } from './routes/discover'
import { EpisodeRoute } from './routes/episode'
import { parseDiscoverSearch } from './routes/discover-search'
import { Home } from './routes/home'
import { AlbumRoute } from './routes/music-album'
import { ArtistRoute } from './routes/music-artist'
import { TrackRoute } from './routes/music-track'
import { Library } from './routes/library'
import { parseLibrarySearch } from './routes/library-search'
import { ListPage } from './routes/list'
import { ListsPage } from './routes/lists'
import { parseListsSearch } from './routes/lists-search'
import { Pending } from './routes/pending'
import { LOGIN_OUTCOMES, PANELS, PANEL_TABS, type LoginOutcome, type Panel, type PanelTab } from './components/sync/panels'
import { Sync } from './routes/sync'
import { TitlePage } from './routes/title'

const rootRoute = createRootRoute({
  component: () => (
    <SessionGate>
      <NoticeProvider>
        <AskWhenProvider>
          <Shell>
            <Outlet />
          </Shell>
        </AskWhenProvider>
      </NoticeProvider>
    </SessionGate>
  ),
})

// As rotas prontas usam o caminho escrito por extenso: é dele que saem os tipos.
const BUILT = [HOME, LIBRARY, SEARCH, CALENDAR, DASHBOARD, DISCOVER, LISTS, SYNC]

const routes = [
  createRoute({
    getParentRoute: () => rootRoute,
    path: HOME.path,
    // O painel "Personalizar" é aberto pela barra de cima, que o diz no endereço.
    validateSearch: (raw: Record<string, unknown>): { customize?: boolean } => ({
      customize: raw.customize === true || undefined,
    }),
    component: Home,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/biblioteca',
    validateSearch: parseLibrarySearch,
    component: Library,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/calendario',
    validateSearch: parseCalendarSearch,
    component: CalendarPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/dashboard',
    validateSearch: parseDashboardSearch,
    component: DashboardPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/descobrir',
    validateSearch: parseDiscoverSearch,
    component: DiscoverPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/listas',
    validateSearch: parseListsSearch,
    component: ListsPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/listas/$id',
    component: ListPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/titulo/$media/$source/$id',
    validateSearch: (raw: Record<string, unknown>): { tab?: string; season?: number } => ({
      tab: typeof raw.tab === 'string' ? raw.tab : undefined,
      season: Number.isInteger(raw.season) ? (raw.season as number) : undefined,
    }),
    component: TitlePage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/titulo/$media/$source/$id/episodio/$code',
    component: EpisodeRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/musica/album/$mbid',
    component: AlbumRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/musica/artista/$mbid',
    component: ArtistRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/musica/faixa/$mbid',
    component: TrackRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/sincronizacao',
    // Sem `batch`, a visão geral; com ele, uma importação. `service` diz qual
    // painel está aberto, e `tab` em que aba ele abre.
    // `login` e `via` são a volta de um login: viram um aviso e saem do endereço.
    validateSearch: (
      raw: Record<string, unknown>,
    ): { batch?: number; review?: number; service?: Panel; tab?: PanelTab; login?: LoginOutcome; via?: Panel } => ({
      batch: Number.isInteger(raw.batch) ? (raw.batch as number) : undefined,
      // A importação cujas dúvidas estão abertas.
      review: Number.isInteger(raw.review) ? (raw.review as number) : undefined,
      service: PANELS.find((one) => one === raw.service),
      tab: PANEL_TABS.find((one) => one === raw.tab),
      login: LOGIN_OUTCOMES.find((one) => one === raw.login),
      via: PANELS.find((one) => one === raw.via),
    }),
    component: Sync,
  }),
  // "Buscar" é a Biblioteca com o campo de busca em foco.
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/buscar',
    beforeLoad: () => {
      throw redirect({ to: '/biblioteca', search: { focus: true }, replace: true })
    },
  }),
  // "Recomendações" e "Em alta" viraram uma tela só.
  ...['/recomendacoes', '/em-alta'].map((path) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path,
      beforeLoad: () => {
        throw redirect({ to: '/descobrir', replace: true })
      },
    }),
  ),
  // O "Diário" é uma visão do Calendário.
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/diario',
    beforeLoad: () => {
      throw redirect({ to: '/calendario', search: { vista: 'diario' }, replace: true })
    },
  }),
  ...ALL_SECTIONS.filter((section) => !BUILT.includes(section)).map((section) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: section.path,
      component: () => <Pending section={section} />,
    }),
  ),
]

const routeTree = rootRoute.addChildren(routes)

/** O histórico só é trocado nos testes. */
export function createAppRouter(history?: RouterHistory) {
  // Voltar de uma página de título cai no mesmo ponto da lista.
  return createRouter({ routeTree, basepath: '/app', history, scrollRestoration: true })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
