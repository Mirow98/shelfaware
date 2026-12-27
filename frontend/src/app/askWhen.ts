import { createContext } from 'react'
import type { Ask } from '../components/title/useAskWhen'

/**
 * Pergunta uma data a partir de um aviso. Quem mandou o aviso pode já ter saído
 * da tela: o painel precisa morar acima das páginas.
 */
export const AskWhenContext = createContext<(ask: Ask) => void>(() => {})
