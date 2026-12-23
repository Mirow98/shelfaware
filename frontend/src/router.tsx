import { createRootRoute, createRoute, createRouter, Outlet, type RouterHistory } from '@tanstack/react-router'
import { SessionGate } from './app/SessionGate'
import { Home } from './routes/home'

const rootRoute = createRootRoute({
  component: () => (
    <SessionGate>
      <Outlet />
    </SessionGate>
  ),
})

const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home })

const routeTree = rootRoute.addChildren([homeRoute])

/** O histórico só é trocado nos testes. */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, basepath: '/app', history })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
