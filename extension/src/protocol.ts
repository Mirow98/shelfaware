// A conversa entre a página do Shelfaware e a extensão (spec 0008). A página tem
// a sua cópia destes tipos em frontend/src/app/extension.ts.
import type { components } from './api/schema'

export const PROTOCOL = 1
export const FROM_PAGE = 'shelfaware-page'
export const FROM_EXTENSION = 'shelfaware-extension'

/** "offline" só existe aqui: o servidor não tem o que fazer com ele. */
export type ServiceState = components['schemas']['ServiceStateEnum'] | 'offline'

export type ServiceStatus = {
  id: string
  name: string
  state: ServiceState
  lastSyncAt: string | null
  /** Ligado, com o perfil confirmado. */
  on: boolean
  /** O nome do perfil esperado. */
  profile: string | null
}

export type PageRequest =
  | { type: 'hello' }
  | { type: 'pair'; code: string }
  | { type: 'sync' }
  | { type: 'cancel' }
  | { type: 'open-login'; service: string }

/** O que a página fica sabendo. Nunca a chave, um cookie ou o que foi assistido. */
export type PageState = {
  type: 'state'
  connected: boolean
  running: boolean
  version: string
  services: ServiceStatus[]
}

export type ExtensionMessage =
  | PageState
  | { type: 'progress'; service: string; read: number }
  | { type: 'needs-login'; service: string }
  | { type: 'done'; ok: boolean }

const CODE = /^[A-Za-z0-9 -]{1,40}$/
const SERVICE = /^[a-z0-9_-]{1,20}$/

/**
 * Lê um pedido da página. Devolve um objeto novo, só com o que se conhece: o
 * que vier a mais não passa adiante.
 */
export function readPageRequest(data: unknown): { id: string; request: PageRequest } | null {
  if (typeof data !== 'object' || data === null) return null
  const { source, protocol, id, type, code, service } = data as Record<string, unknown>
  if (source !== FROM_PAGE || protocol !== PROTOCOL || typeof id !== 'string' || id.length > 40) return null
  if (type === 'hello' || type === 'sync' || type === 'cancel') return { id, request: { type } }
  if (type === 'pair' && typeof code === 'string' && CODE.test(code)) return { id, request: { type, code } }
  if (type === 'open-login' && typeof service === 'string' && SERVICE.test(service)) {
    return { id, request: { type, service } }
  }
  return null
}
