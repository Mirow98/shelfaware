// O que a extensão faz em segundo plano: guarda a chave, conecta, liga serviços,
// sincroniza e avisa as páginas. O Firefox o desliga quando ocioso, então tudo o
// que importa está no armazenamento.
import { browser, type Browser } from 'wxt/browser'
import { isAt, originPattern, readAddress } from './address'
import { Refused, Rejected, server, Unreachable, type Server } from './api'
import { readPageRequest, FROM_PAGE, PROTOCOL, type ExtensionMessage, type PageState } from './protocol'
import type { ServiceState, ServiceStatus } from './protocol'
import { SERVICES } from './services'
import { NeedsLogin, Offline, OtherProfile, ServiceRefused, type Service } from './services/types'
import * as store from './store'
import { load, loginWindow, pending, save, setService, setSetup, type Problem, type Saved } from './store'
import { retrying, sleep, syncService } from './sync'

const BRIDGE = '/content-scripts/bridge.js'
const DAY = 24 * 60 * 60 * 1000
/** Ao abrir o Shelfaware, vale sincronizar se faz mais que isto. */
const STALE_ON_OPEN = 6 * 60 * 60 * 1000
const PERMISSION_STEP = 500
const PERMISSION_WAIT = 2 * 60 * 1000
/** Depois de tantos dias de recusa, só quando a pessoa pedir. */
const GIVE_UP = 3
/** Uma chamada à API do Firefox de tempos em tempos o impede de desligar. */
const KEEP_AWAKE = 20_000

export type PopupService = ServiceStatus & {
  origin: string
  /** Ligando: o perfil ainda não foi confirmado. */
  turning: boolean
  checking: boolean
  /** O perfil achado no navegador, à espera de confirmação. */
  found: string | null
}

export type Status = {
  connected: boolean
  address: string
  /** Esperando o Firefox dar a permissão. */
  waiting: boolean
  permitted: boolean
  running: boolean
  /** Itens do histórico lidos na sincronização em andamento. */
  read: number | null
  problem: Problem | null
  version: string
  services: PopupService[]
}

export type PopupRequest =
  | { type: 'status' }
  | { type: 'pair'; address: string; code: string }
  | { type: 'cancel-pair' }
  | { type: 'sync' }
  | { type: 'cancel' }
  | { type: 'disconnect' }
  | { type: 'restore' }
  | { type: 'enable'; service: string }
  | { type: 'confirm'; service: string }
  | { type: 'turn-off'; service: string }
  | { type: 'login'; service: string }

type Options = {
  services?: Service[]
  makeServer?: (address: string, key?: string) => Server
  wait?: typeof sleep
  now?: () => number
}

const permitted = (address: string) => browser.permissions.contains({ origins: [originPattern(address)] })
const allowed = (service: Service) => browser.permissions.contains({ origins: [service.origin] })

async function browserName() {
  const { os } = await browser.runtime.getPlatformInfo().catch(() => ({ os: '' }))
  return ['Firefox', os].filter(Boolean).join(' · ')
}

function needsAttention({ problem, services = {}, setup = {} }: Saved) {
  const asking: Problem[] = ['refused_key', 'no_permission', 'outdated']
  return (
    (problem !== undefined && asking.includes(problem)) ||
    Object.values(services).some((one) => ['needs_login', 'changed', 'refused'].includes(one.state)) ||
    Object.values(setup).some((one) => one.found && !one.profile)
  )
}

function stateOf(error: unknown): ServiceState {
  if (error instanceof NeedsLogin) return 'needs_login'
  if (error instanceof OtherProfile) return 'other_profile'
  if (error instanceof ServiceRefused) return 'refused'
  if (error instanceof Offline) return 'offline'
  return 'changed'
}

export function createBackground({
  services = SERVICES,
  makeServer = server,
  wait = sleep,
  now = Date.now,
}: Options = {}) {
  let running: Promise<void> | null = null
  let pairing: Promise<void> | null = null
  let enabling: Promise<void> | null = null
  let loggingIn: Promise<void> | null = null
  let abort: AbortController | null = null
  let reading: { service: string; read: number } | null = null

  const byId = (id: string) => services.find((service) => service.id === id)

  async function status(): Promise<Status> {
    const saved = await load()
    const waiting = await pending.get()
    // Desligado no meio de ligar: retoma.
    if (Object.values(saved.setup ?? {}).some((one) => one.checking)) void finishEnabling()
    return {
      connected: !!saved.key,
      address: saved.address ?? waiting?.address ?? '',
      waiting: !!waiting,
      permitted: saved.address ? await permitted(saved.address) : false,
      running: !!running,
      read: reading?.read ?? null,
      problem: saved.problem ?? null,
      version: browser.runtime.getManifest().version,
      services: services.map(({ id, name, origin }) => {
        const setup = saved.setup?.[id]
        const record = saved.services?.[id]
        return {
          id,
          name,
          origin,
          state: record?.state ?? 'ok',
          lastSyncAt: record?.lastSyncAt ?? null,
          on: !!setup?.profile,
          profile: setup?.profile?.name ?? null,
          turning: !!setup && !setup.profile,
          checking: !!setup?.checking,
          found: setup?.found?.name ?? null,
        }
      }),
    }
  }

  async function pageState(): Promise<PageState> {
    const { connected, version, services: each } = await status()
    const shown = each.map(({ id, name, state, lastSyncAt, on, profile }) => ({
      id,
      name,
      state,
      lastSyncAt,
      on,
      profile,
    }))
    return { type: 'state', connected, running: !!running, version, services: shown }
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
    // Quem ligou o serviço escolheu para onde o histórico vai: em outro
    // endereço, só ligando e confirmando o perfil de novo.
    if ((await load()).address !== address) await turnEverythingOff()
    await store.clearConnection()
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

  /** O perfil ativo no navegador, para a pessoa confirmar. Nada mais é lido. */
  async function find(service: Service) {
    try {
      const { profile, name } = await service.check()
      // Pode ter sido cancelado enquanto se perguntava.
      if (!(await load()).setup?.[service.id]) return
      await setSetup(service.id, { found: { id: profile, name } })
      await setService(service.id, { state: 'ok' })
    } catch (error) {
      if (!(await load()).setup?.[service.id]) return
      await setSetup(service.id, {})
      await setService(service.id, { state: stateOf(error) })
    }
    await announce()
  }

  async function awaitServices() {
    for (let waited = 0; waited <= PERMISSION_WAIT; waited += PERMISSION_STEP) {
      const { setup = {} } = await load()
      const asked = services.filter((service) => setup[service.id]?.checking)
      if (!asked.length) return
      for (const service of asked) if (await allowed(service)) await find(service)
      await wait(PERMISSION_STEP)
    }
    const { setup = {} } = await load()
    for (const service of services) if (setup[service.id]?.checking) await setSetup(service.id, undefined)
  }

  function finishEnabling() {
    enabling ??= awaitServices().finally(() => {
      enabling = null
    })
    return enabling
  }

  async function confirm(id: string) {
    const found = (await load()).setup?.[id]?.found
    if (!found) return
    await setSetup(id, { profile: found })
    await setService(id, {
      state: 'ok',
      lastSyncAt: null,
      triedAt: undefined,
      refusals: 0,
      refusedAt: undefined,
      paused: false,
    })
    await announce()
    void sync(true)
  }

  async function turnOff(id: string) {
    const service = byId(id)
    if (!service) return
    if (reading?.service === id) abort?.abort()
    await setSetup(id, undefined)
    await store.removeService(id)
    await browser.permissions.remove({ origins: [service.origin] }).catch(() => undefined)
    await announce()
  }

  async function turnEverythingOff() {
    for (const { id } of services) if ((await load()).setup?.[id]) await turnOff(id)
    await save({ setup: undefined })
  }

  /** A página de verdade do serviço, numa janela pequena com o endereço à vista. */
  async function login(id: string) {
    const service = byId(id)
    if (!service || !(await allowed(service))) return
    const opened = await browser.windows.create({ url: service.loginUrl, type: 'popup', width: 520, height: 720 })
    if (opened?.id !== undefined) await loginWindow.set({ window: opened.id, service: id })
  }

  async function finishLogin(window: number, url: string) {
    const open = await loginWindow.get()
    const service = open && byId(open.service)
    if (!open || open.window !== window || !service?.signedIn(url)) return
    const setup = (await load()).setup?.[service.id]
    if (!setup) return
    let found
    try {
      found = await service.check()
    } catch {
      // Ainda não terminou de entrar: a próxima página tenta de novo.
      return
    }
    // Outro perfil: a janela fica, para a pessoa trocar.
    if (setup.profile && found.profile !== setup.profile.id) return
    await loginWindow.clear()
    await browser.windows.remove(window).catch(() => undefined)
    if (!setup.profile) await setSetup(service.id, { found: { id: found.profile, name: found.name } })
    await setService(service.id, { state: 'ok', triedAt: undefined })
    await announce()
    if (setup.profile) void sync(true)
  }

  /** Uma conferência por vez: a janela navega várias vezes durante o login. */
  function pageLoaded(window: number, url: string) {
    loggingIn ??= finishLogin(window, url).finally(() => {
      loggingIn = null
    })
    return loggingIn
  }

  async function windowClosed(window: number) {
    if ((await loginWindow.get())?.window === window) await loginWindow.clear()
  }

  const cancel = () => abort?.abort()

  async function disconnect() {
    const { address, key } = await load()
    cancel()
    // O servidor pode estar fora: a chave é apagada aqui de todo modo.
    if (address && key) await makeServer(address, key).disconnect().catch(() => undefined)
    await pending.clear()
    await loginWindow.clear()
    await save({ key: undefined })
    await announce()
    await unregisterBridge()
    await store.clear()
    await browser.action.setBadgeText({ text: '' })
    const origins = [...services.map((service) => service.origin), ...(address ? [originPattern(address)] : [])]
    await browser.permissions.remove({ origins }).catch(() => undefined)
  }

  /** Recusado, espera o dia seguinte; sozinho, uma vez por dia. */
  function due(record: store.ServiceRecord | undefined, asked: boolean) {
    if (record?.refusedAt !== undefined && now() - record.refusedAt < DAY) return false
    if (asked) return true
    if (record?.paused || (record?.refusals ?? 0) >= GIVE_UP) return false
    return now() - (record?.triedAt ?? 0) >= DAY
  }

  /** Os serviços ligados a sincronizar agora. */
  async function ready(asked: boolean) {
    const { setup = {}, services: records = {} } = await load()
    const found = []
    for (const service of services) {
      if (!setup[service.id]?.profile) continue
      // A permissão retirada pelo Firefox desliga o serviço.
      if (!(await allowed(service))) await turnOff(service.id)
      else if (due(records[service.id], asked)) found.push(service)
    }
    return found
  }

  async function syncOne(api: Server, service: Service, signal: AbortSignal) {
    const profile = (await load()).setup?.[service.id]?.profile
    if (!profile) return true
    // O servidor antes: com ele fora, o serviço nem é procurado.
    const since = await retrying(() => api.stoppedAt(service.id, profile.id), wait)
    await setService(service.id, { triedAt: now(), paused: false })
    reading = { service: service.id, read: 0 }
    try {
      const session = await service.check(signal)
      if (session.profile !== profile.id) throw new OtherProfile()
      const progress = (read: number) => {
        reading = { service: service.id, read }
        void tell({ type: 'progress', service: service.id, read })
      }
      await syncService(api, service, { session, since, signal, progress, wait })
      await setService(service.id, {
        state: 'ok',
        lastSyncAt: new Date(now()).toISOString(),
        refusals: 0,
        refusedAt: undefined,
      })
      return true
    } catch (error) {
      // O que é do servidor vale para todos os serviços.
      if (error instanceof Refused || error instanceof Unreachable || error instanceof Rejected) throw error
      const record = (await load()).services?.[service.id]
      if (signal.aborted) {
        // Cancelar a primeira não a deixa recomeçar sozinha.
        if (record && !record.lastSyncAt) await setService(service.id, { paused: true })
        return true
      }
      const state = stateOf(error)
      await setService(service.id, { state })
      if (state === 'offline') {
        // Sem ter lido nada, vale tentar na próxima hora.
        if (!reading.read) await setService(service.id, { triedAt: undefined })
        return false
      }
      if (state === 'refused') {
        const today = new Date(now()).toDateString()
        const again = record?.refusedAt !== undefined && new Date(record.refusedAt).toDateString() === today
        await setService(service.id, { refusals: (record?.refusals ?? 0) + (again ? 0 : 1), refusedAt: now() })
      }
      await api.report(service.id, profile.id, state).catch(() => undefined)
      if (state === 'needs_login') await tell({ type: 'needs-login', service: service.id })
      return false
    } finally {
      reading = null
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
    const mine = await ready(asked)
    const controller = new AbortController()
    abort = controller
    const awake = setInterval(() => void browser.runtime.getPlatformInfo(), KEEP_AWAKE)
    let ok = true
    try {
      // Sem nada a mandar, ainda se apresenta: mostra que está vivo e descobre
      // uma chave cancelada.
      if (!mine.length && services[0]) {
        const profile = (await load()).setup?.[services[0].id]?.profile
        await api.stoppedAt(services[0].id, profile?.id ?? '')
      }
      for (const service of mine) {
        if (controller.signal.aborted) break
        ok = (await syncOne(api, service, controller.signal)) && ok
      }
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
    } finally {
      clearInterval(awake)
      abort = null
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
    const { key, lastRunAt = 0, setup = {}, services: records = {} } = await load()
    if (!key) return
    // Um serviço que ficou para trás, por falta de internet, não espera o dia.
    const behind = services.some((service) => setup[service.id]?.profile && due(records[service.id], false))
    if (behind || now() - lastRunAt >= age) await sync(false)
  }

  /** O pedido de uma página, já conferido de onde veio. */
  async function fromPage(data: unknown, address: string) {
    const read = readPageRequest({ ...(data as object), source: FROM_PAGE, protocol: PROTOCOL, id: '' })
    if (!read) return undefined
    const { request } = read
    if (request.type === 'hello') void syncIfOlderThan(STALE_ON_OPEN)
    if (request.type === 'sync') void sync(true)
    if (request.type === 'cancel') cancel()
    // Só com o código: o endereço é o desta página, já conhecido.
    if (request.type === 'pair' && !(await load()).key) await pair(address, request.code)
    if (request.type === 'open-login') {
      await login(request.service)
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
    if (request.type === 'cancel') cancel()
    if (request.type === 'disconnect') await disconnect()
    if (request.type === 'enable' && byId(request.service)) {
      await setSetup(request.service, { checking: true })
      void finishEnabling()
    }
    if (request.type === 'confirm') await confirm(request.service)
    if (request.type === 'turn-off') await turnOff(request.service)
    if (request.type === 'login') await login(request.service)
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

  return {
    handle,
    status,
    pair,
    sync,
    cancel,
    disconnect,
    restore,
    announce,
    finishPairing,
    finishEnabling,
    pageLoaded,
    windowClosed,
    tick: () => syncIfOlderThan(DAY),
  }
}
