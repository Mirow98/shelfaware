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

export type Profile = { id: string; name: string }

export type ServiceRecord = {
  state: ServiceState
  lastSyncAt: string | null
  /** A última tentativa: a sozinha é uma por dia. */
  triedAt?: number
  /** Dias seguidos em que o serviço recusou. */
  refusals?: number
  refusedAt?: number
  /** A primeira foi cancelada: só de novo quando a pessoa pedir. */
  paused?: boolean
}

/** Ligar um serviço: o perfil encontrado vira o escolhido quando confirmado. */
export type Setup = { profile?: Profile; found?: Profile; checking?: boolean }

export type Saved = {
  address?: string
  key?: string
  problem?: Problem
  lastRunAt?: number
  services?: Record<string, ServiceRecord>
  setup?: Record<string, Setup>
  /** O aparelho que o Crunchyroll vê: um número ao acaso, desta instalação. */
  device?: string
}

/** Um código esperando o Firefox dar a permissão. Só na memória. */
export type Pending = { address: string; code: string }

/** O que é de uma conexão; os serviços ligados continuam na seguinte, se for no mesmo endereço. */
const CONNECTION = ['address', 'key', 'problem', 'lastRunAt', 'services'] as const
const KEYS = [...CONNECTION, 'setup', 'device'] as const

export const load = async () => (await browser.storage.local.get([...KEYS])) as Saved

/** `undefined` apaga. */
export async function save(patch: Saved) {
  const gone = Object.entries(patch).filter(([, value]) => value === undefined)
  const kept = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))
  if (gone.length) await browser.storage.local.remove(gone.map(([name]) => name))
  if (Object.keys(kept).length) await browser.storage.local.set(kept)
}

export async function setService(id: string, patch: Partial<ServiceRecord>) {
  const { services = {} } = await load()
  const before = services[id] ?? { state: 'ok', lastSyncAt: null }
  await save({ services: { ...services, [id]: { ...before, ...patch } } })
}

export async function removeService(id: string) {
  const { services = {} } = await load()
  await save({ services: Object.fromEntries(Object.entries(services).filter(([name]) => name !== id)) })
}

/** `undefined` desliga o serviço. */
export async function setSetup(id: string, value: Setup | undefined) {
  const { setup = {} } = await load()
  const rest = Object.fromEntries(Object.entries(setup).filter(([name]) => name !== id))
  await save({ setup: value ? { ...rest, [id]: value } : rest })
}

export async function deviceId() {
  const { device } = await load()
  if (device) return device
  const made = crypto.randomUUID()
  await save({ device: made })
  return made
}

export const clearConnection = () => browser.storage.local.remove([...CONNECTION])
export const clear = () => browser.storage.local.remove([...KEYS])

export const pending = {
  get: async () => (await browser.storage.session.get('pending')).pending as Pending | undefined,
  set: (value: Pending) => browser.storage.session.set({ pending: value }),
  clear: () => browser.storage.session.remove('pending'),
}

/** A janela de login aberta, e de qual serviço. */
export const loginWindow = {
  get: async () => (await browser.storage.session.get('login')).login as { window: number; service: string } | undefined,
  set: (value: { window: number; service: string }) => browser.storage.session.set({ login: value }),
  clear: () => browser.storage.session.remove('login'),
}
