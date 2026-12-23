import { createRootRoute, createRoute, createRouter, Outlet, type RouterHistory } from '@tanstack/react-router'
import { ALL_SECTIONS, HOME } from './app/sections'
import { SessionGate } from './app/SessionGate'
import { Shell } from './app/Shell'
import { Home } from './routes/home'
import { Pending } from './routes/pending'

const rootRoute = createRootRoute({
  component: () => (
    <SessionGate>
      <Shell>
        <Outlet />
      </Shell>
    </SessionGate>
  ),
})

const routes = [
  createRoute({ getParentRoute: () => rootRoute, path: HOME.path, component: Home }),
  ...ALL_SECTIONS.filter((section) => section !== HOME).map((section) =>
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
  return createRouter({ routeTree, basepath: '/app', history })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
