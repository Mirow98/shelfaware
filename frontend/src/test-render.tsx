// Componentes que gravam precisam do cliente de consultas em volta, e os que
// têm links, do roteador.
import { QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, RouterContextProvider } from '@tanstack/react-router'
import { render as renderBare } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { createQueryClient } from './app/session'
import { createAppRouter } from './router'

export function render(ui: ReactElement) {
  const client = createQueryClient()
  const router = createAppRouter(createMemoryHistory())
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <RouterContextProvider router={router}>{children}</RouterContextProvider>
    </QueryClientProvider>
  )
  return renderBare(ui, { wrapper })
}
