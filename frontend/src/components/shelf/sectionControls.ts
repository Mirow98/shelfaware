import { createContext, type PointerEvent, type ReactNode } from 'react'

/** O que o Início põe no cabeçalho de cada seção para arrumá-las. */
export const SectionControls = createContext<{
  controls?: ReactNode
  /** Começa a arrastar a seção pelo nome. */
  onGrab?: (event: PointerEvent) => void
}>({})
