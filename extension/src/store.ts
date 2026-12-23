// O que a extensão guarda. Nada vai para o Firefox Sync.
import { browser } from 'wxt/browser'
import type { ServiceState } from './protocol'

export type Problem =
  | 'invalid_code'
  | 'too_many'
  | 'unreachable'
  | 'refused_key'
  | 'no_permission'
  | 'outdated'
  | 'server'

export type Saved = {
  address?: string
  key?: string
  problem?: Problem
  lastRunAt?: number
  services?: Record<string, { state: ServiceState; lastSyncAt: string | null }>
}

/** Um código esperando o Firefox dar a permissão. Só na memória. */
export type Pending = { address: string; code: string }

const KEYS = ['address', 'key', 'problem', 'lastRunAt', 'services'] as const

export const load = async () => (await browser.storage.local.get([...KEYS])) as Saved

/** `undefined` apaga. */
export async function save(patch: Saved) {
  const gone = Object.entries(patch).filter(([, value]) => value === undefined)
  const kept = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))
  if (gone.length) await browser.storage.local.remove(gone.map(([name]) => name))
  if (Object.keys(kept).length) await browser.storage.local.set(kept)
}

export async function setService(id: string, state: ServiceState, lastSyncAt?: string) {
  const { services = {} } = await load()
  const before = services[id]?.lastSyncAt ?? null
  await save({ services: { ...services, [id]: { state, lastSyncAt: lastSyncAt ?? before } } })
}

export const clear = () => browser.storage.local.remove([...KEYS])

export const pending = {
  get: async () => (await browser.storage.session.get('pending')).pending as Pending | undefined,
  set: (value: Pending) => browser.storage.session.set({ pending: value }),
  clear: () => browser.storage.session.remove('pending'),
}
