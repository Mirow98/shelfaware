// O que a extensão faz em segundo plano: guarda a chave, conecta, sincroniza e
// avisa as páginas. O Firefox o desliga quando ocioso, então tudo o que importa
// está no armazenamento.
import { browser, type Browser } from 'wxt/browser'
import { isAt, originPattern, readAddress } from './address'
import { Refused, Rejected, server, Unreachable, type Server } from './api'
import { readPageRequest, FROM_PAGE, PROTOCOL, type ExtensionMessage, type PageState } from './protocol'
import type { ServiceStatus } from './protocol'
import { SERVICES } from './services'
import { NeedsLogin, OtherProfile, ServiceRefused, type Service } from './services/types'
import { clear, load, pending, save, setService, type Problem, type Saved } from './store'
import { sleep, syncService } from './sync'

const BRIDGE = '/content-scripts/bridge.js'
const DAY = 24 * 60 * 60 * 1000
/** Ao abrir o Shelfaware, vale sincronizar se faz mais que isto. */
const STALE_ON_OPEN = 6 * 60 * 60 * 1000
const PERMISSION_STEP = 500
const PERMISSION_WAIT = 2 * 60 * 1000

export type Status = {
  connected: boolean
  address: string
  /** Esperando o Firefox dar a permissão. */
  waiting: boolean
  permitted: boolean
  running: boolean
  problem: Problem | null
  version: string
  services: ServiceStatus[]
}

export type PopupRequest =
  | { type: 'status' }
  | { type: 'pair'; address: string; code: string }
  | { type: 'cancel-pair' }
  | { type: 'sync' }
  | { type: 'disconnect' }
  | { type: 'restore' }

type Options = {
  services?: Service[]
  makeServer?: (address: string, key?: string) => Server
  wait?: typeof sleep
  now?: () => number
}

const permitted = (address: string) => browser.permissions.contains({ origins: [originPattern(address)] })

async function browserName() {
  const { os } = await browser.runtime.getPlatformInfo().catch(() => ({ os: '' }))
  return ['Firefox', os].filter(Boolean).join(' · ')
}

function needsAttention({ problem, services = {} }: Saved) {
  const asking: Problem[] = ['refused_key', 'no_permission', 'outdated']
  return (
    (problem !== undefined && asking.includes(problem)) ||
    Object.values(services).some((one) => ['needs_login', 'changed', 'refused'].includes(one.state))
  )
}

export function createBackground({
  services = SERVICES,
  makeServer = server,
  wait = sleep,
  now = Date.now,
}: Options = {}) {
  let running: Promise<void> | null = null
  let pairing: Promise<void> | null = null

  async function status(): Promise<Status> {
    const saved = await load()
    const waiting = await pending.get()
    return {
      connected: !!saved.key,
      address: saved.address ?? waiting?.address ?? '',
      waiting: !!waiting,
      permitted: saved.address ? await permitted(saved.address) : false,
      running: !!running,
      problem: saved.problem ?? null,
      version: browser.runtime.getManifest().version,
      services: services.map(({ id, name }) => ({
        id,
        name,
        state: saved.services?.[id]?.state ?? 'ok',
        lastSyncAt: saved.services?.[id]?.lastSyncAt ?? null,
      })),
    }
  }

  async function pageState(): Promise<PageState> {
    const { connected, version, services: each } = await status()
    return { type: 'state', connected, running: !!running, version, services: each }
  }

  /** Fala com todas as abas abertas desta instância, e só com elas. */
  async function tell(message: ExtensionMessage) {
    const { address } = await load()
    if (!address) return
    const tabs = await browser.tabs.query({ url: originPattern(address) }).catch(() => [])
    await Promise.all(
      tabs.map((tab) =>
        tab.id !== undefined && tab.url && isAt(tab.url, address)
          ? browser.tabs.sendMessage(tab.id, { to: 'page', message }).catch(() => undefined)
          : undefined,
      ),
    )
  }

  async function announce() {
    await browser.action.setBadgeText({ text: needsAttention(await load()) ? '!' : '' })
    await tell(await pageState())
  }

  async function unregisterBridge() {
    // Falha quando não há nada registrado.
    await browser.scripting.unregisterContentScripts({ ids: ['bridge'] }).catch(() => undefined)
  }

  /** A ponte roda só no endereço conectado, inclusive nas abas já abertas. */
  async function registerBridge(address: string) {
    await unregisterBridge()
    const matches = [originPattern(address)]
    await browser.scripting.registerContentScripts([
      { id: 'bridge', js: [BRIDGE], matches, runAt: 'document_idle', persistAcrossSessions: true },
    ])
    const tabs = await browser.tabs.query({ url: matches }).catch(() => [])
    for (const tab of tabs) {
      if (tab.id === undefined) continue
      await browser.scripting.executeScript({ target: { tabId: tab.id }, files: [BRIDGE] }).catch(() => undefined)
    }
  }

  async function connect(address: string, code: string) {
    await pending.clear()
    let key: string
    try {
      key = (await makeServer(address).pair(code, await browserName())).key
    } catch (error) {
      const tooMany = error instanceof Rejected && error.status === 429
      await save({ problem: tooMany ? 'too_many' : error instanceof Rejected ? 'invalid_code' : 'unreachable' })
      return announce()
    }
    await clear()
    await save({ address, key })
    await registerBridge(address)
    await announce()
  }

  // O popup pode fechar enquanto o Firefox pergunta: quem espera é daqui.
  async function awaitPermission() {
    for (let waited = 0; waited <= PERMISSION_WAIT; waited += PERMISSION_STEP) {
      const asked = await pending.get()
      if (!asked) return
      if (await permitted(asked.address)) return connect(asked.address, asked.code)
      await wait(PERMISSION_STEP)
    }
    await pending.clear()
    await save({ problem: 'no_permission' })
    await announce()
  }

  function finishPairing() {
    pairing ??= awaitPermission().finally(() => {
      pairing = null
    })
    return pairing
  }

  async function startPairing(typed: string, code: string) {
    const address = readAddress(typed)
    if (!address || !code.trim()) return false
    await pending.set({ address, code: code.trim() })
    await save({ problem: undefined })
    return true
  }

  async function pair(typed: string, code: string) {
    if (await startPairing(typed, code)) await finishPairing()
  }

  async function cancelPairing() {
    await pending.clear()
    await save({ problem: 'no_permission' })
    await announce()
  }

  async function disconnect() {
    const { address, key } = await load()
    // O servidor pode estar fora: a chave é apagada aqui de todo modo.
    if (address && key) await makeServer(address, key).disconnect().catch(() => undefined)
    await pending.clear()
    await save({ key: undefined })
    await announce()
    await unregisterBridge()
    await clear()
    await browser.action.setBadgeText({ text: '' })
    if (address) await browser.permissions.remove({ origins: [originPattern(address)] }).catch(() => undefined)
  }

  async function syncOne(api: Server, service: Service) {
    let profile = ''
    try {
      profile = (await service.check()).profile
      const progress = (sent: number, total: number) =>
        void tell({ type: 'progress', service: service.id, sent, total })
      await syncService(api, service, { profile, progress, wait })
      await setService(service.id, 'ok', new Date(now()).toISOString())
      return true
    } catch (error) {
      // O que é do servidor vale para todos os serviços.
      if (error instanceof Refused || error instanceof Unreachable || error instanceof Rejected) throw error
      const state =
        error instanceof NeedsLogin
          ? 'needs_login'
          : error instanceof OtherProfile
            ? 'other_profile'
            : error instanceof ServiceRefused
              ? 'refused'
              : 'changed'
      await setService(service.id, state)
      await api.report(service.id, profile, state).catch(() => undefined)
      if (state === 'needs_login') await tell({ type: 'needs-login', service: service.id })
      return false
    }
  }

  async function run(asked: boolean) {
    const { address, key } = await load()
    if (!address || !key) return
    if (!(await permitted(address))) {
      await save({ problem: 'no_permission' })
      return
    }
    await save({ problem: undefined })
    await announce()
    const api = makeServer(address, key)
    const mine = services.filter((service) => asked || service.automatic)
    let ok = true
    try {
      // Sem nada a mandar, ainda se apresenta: mostra que está vivo e descobre
      // uma chave cancelada.
      if (!mine.length && services[0]) await api.stoppedAt(services[0].id, '')
      for (const service of mine) ok = (await syncOne(api, service)) && ok
      // Sem falar com o servidor não conta: a próxima hora tenta de novo.
      await save({ lastRunAt: now() })
    } catch (error) {
      ok = false
      if (error instanceof Refused) await save({ key: undefined, problem: 'refused_key' })
      else if (error instanceof Unreachable) await save({ problem: 'unreachable' })
      else {
        const outdated = error instanceof Rejected && error.detail === 'unsupported_format'
        await save({ problem: outdated ? 'outdated' : 'server' })
      }
    }
    await tell({ type: 'done', ok })
  }

  /** Uma sincronização por vez: quem pede durante outra espera a mesma. */
  function sync(asked: boolean) {
    running ??= run(asked).finally(() => {
      running = null
      return announce()
    })
    return running
  }

  async function syncIfOlderThan(age: number) {
    const { key, lastRunAt = 0 } = await load()
    if (key && now() - lastRunAt >= age) await sync(false)
  }

  /** O pedido de uma página, já conferido de onde veio. */
  async function fromPage(data: unknown, address: string) {
    const read = readPageRequest({ ...(data as object), source: FROM_PAGE, protocol: PROTOCOL, id: '' })
    if (!read) return undefined
    const { request } = read
    if (request.type === 'hello') void syncIfOlderThan(STALE_ON_OPEN)
    if (request.type === 'sync') void sync(true)
    // Só com o código: o endereço é o desta página, já conhecido.
    if (request.type === 'pair' && !(await load()).key) await pair(address, request.code)
    if (request.type === 'open-login') {
      const url = services.find((service) => service.id === request.service)?.loginUrl
      if (url) await browser.windows.create({ url, type: 'popup' })
      return undefined
    }
    return pageState()
  }

  async function fromPopup(request: PopupRequest) {
    // Devolve já com o código esperando; a permissão pode demorar.
    if (request.type === 'pair' && (await startPairing(request.address, request.code))) void finishPairing()
    if (request.type === 'restore') await restore()
    if (request.type === 'cancel-pair') await cancelPairing()
    if (request.type === 'sync') void sync(true)
    if (request.type === 'disconnect') await disconnect()
    return status()
  }

  /** Aceita o popup e a ponte da instância conectada; o resto é ignorado. */
  async function handle(message: unknown, sender: Browser.runtime.MessageSender) {
    if (sender.id !== browser.runtime.id || typeof message !== 'object' || message === null) return undefined
    const { from, request } = message as { from?: string; request?: unknown }
    if (from === 'popup' && sender.url?.startsWith(browser.runtime.getURL('/'))) {
      return fromPopup(request as PopupRequest)
    }
    if (from === 'bridge' && sender.tab && sender.url) {
      const { address } = await load()
      if (address && isAt(sender.url, address)) return fromPage(request, address)
    }
    return undefined
  }

  /** Depois de atualizar a extensão ou de a permissão voltar. */
  async function restore() {
    const { address, key } = await load()
    if (address && key && (await permitted(address))) {
      await save({ problem: undefined })
      await registerBridge(address)
    }
    await announce()
  }

  return { handle, status, pair, sync, disconnect, restore, announce, finishPairing, tick: () => syncIfOlderThan(DAY) }
}
