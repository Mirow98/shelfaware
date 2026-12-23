// Componentes que gravam precisam do cliente de consultas em volta.
import { QueryClientProvider } from '@tanstack/react-query'
import { render as renderBare } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { createQueryClient } from './app/session'

export function render(ui: ReactElement) {
  const client = createQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderBare(ui, { wrapper })
}
