import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Browser } from 'wxt/browser'
import { Refused, Rejected, Unreachable, type Part, type Server } from '../src/api'
import { createBackground, type Status } from '../src/background'
import { Changed, NeedsLogin, Offline, ServiceRefused, type Service } from '../src/services/types'
import { load, loginWindow, pending, save } from '../src/store'
import { fakeFirefox } from './firefox'
import { chunks, fakeService, SESSION, viewing } from './services'

const ADDRESS = 'http://127.0.0.1:8100'
const PATTERN = 'http://127.0.0.1/*'
const KEY = 'chave-secreta'
const HOUR = 60 * 60 * 1000
const ORIGIN = 'https://exemplo.test/*'
const ON = { exemplo: { profile: { id: SESSION.profile, name: SESSION.name } } }

describe('background', () => {
  let firefox: ReturnType<typeof fakeFirefox>
  let parts: Part[]
  let server: { [Name in keyof Server]: ReturnType<typeof vi.fn> }
  let clock: number
  const makeServer = vi.fn()

  beforeEach(() => {
    firefox = fakeFirefox()
    parts = []
    clock = Date.parse('2026-12-23T12:00:00Z')
    server = {
      pair: vi.fn(async () => ({ key: KEY })),
      disconnect: vi.fn(async () => undefined),
      stoppedAt: vi.fn(async () => null),
      report: vi.fn(async () => undefined),
      sendPart: vi.fn(async (part: Part) => {
        parts.push(part)
        return { new: part.viewings.length, repeated: 0, refused: [] }
      }),
    }
    makeServer.mockReset().mockReturnValue(server)
  })

  const background = (options: Parameters<typeof createBackground>[0] = {}) =>
    createBackground({
      makeServer,
      services: [fakeService()],
      wait: async () => undefined,
      now: () => clock,
      ...options,
    })

  async function connected(extra: Parameters<typeof save>[0] = {}) {
    firefox.granted.add(PATTERN)
    await save({ address: ADDRESS, key: KEY, ...extra })
    firefox.tabs.push({ id: 1, url: `${ADDRESS}/app/sincronizacao` }, { id: 2, url: 'http://127.0.0.1:5173/app/' })
  }

  /** Conectado, com o serviço ligado e o perfil confirmado. */
  async function turnedOn(extra: Parameters<typeof save>[0] = {}) {
    firefox.granted.add(ORIGIN)
    await connected({ setup: ON, ...extra })
  }

  const sender = (from: object) => from as Browser.runtime.MessageSender
  const fromPopup = sender({ id: 'extension@shelfaware', url: 'moz-extension://abc/popup.html' })
  const fromPage = (url = `${ADDRESS}/app/sincronizacao`) =>
    sender({ id: 'extension@shelfaware', url, tab: { id: 1 } })
  const told = () => firefox.said.map((one) => (one.message as { message: { type: string } }).message)

  describe('connecting', () => {
    it('pairs, keeps the key and runs the bridge only at that address', async () => {
      firefox.granted.add(PATTERN)
      const app = background()

      await app.pair('127.0.0.1:8100', ' ABCD-1234 ')

      expect(makeServer).toHaveBeenCalledWith(ADDRESS)
      expect(server.pair).toHaveBeenCalledWith('ABCD-1234', 'Firefox · linux')
      expect(await load()).toMatchObject({ address: ADDRESS, key: KEY })
      expect(firefox.calls.register).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'bridge', matches: [PATTERN], persistAcrossSessions: true }),
      ])
      expect((await app.status()).connected).toBe(true)
    })

    it('waits for the permission, even with the window closed', async () => {
      const app = background({
        wait: async () => {
          firefox.granted.add(PATTERN)
        },
      })

      await app.pair(ADDRESS, 'ABCD')

      expect(server.pair).toHaveBeenCalledOnce()
    })

    it('gives up without the permission and never calls the server', async () => {
      const app = background()

      await app.pair(ADDRESS, 'ABCD')

      expect(server.pair).not.toHaveBeenCalled()
      expect(await app.status()).toMatchObject({ connected: false, waiting: false, problem: 'no_permission' })
    })

    it('answers the window while the permission is still being asked', async () => {
      const app = background({ wait: () => new Promise(() => undefined) })
      const message = { from: 'popup', request: { type: 'pair', address: ADDRESS, code: 'ABCD' } }

      const status = (await app.handle(message, fromPopup)) as Status

      expect(status).toMatchObject({ waiting: true, address: ADDRESS })
      await app.handle({ from: 'popup', request: { type: 'cancel-pair' } }, fromPopup)
      expect(await pending.get()).toBeUndefined()
    })

    it.each([
      [new Rejected(400, 'Invalid code'), 'invalid_code'],
      [new Rejected(429, 'Throttled'), 'too_many'],
      [new Unreachable(), 'unreachable'],
    ])('says why it did not connect (%s)', async (error, problem) => {
      firefox.granted.add(PATTERN)
      server.pair.mockRejectedValue(error)
      const app = background()

      await app.pair(ADDRESS, 'ABCD')

      expect(await app.status()).toMatchObject({ connected: false, problem })
    })

    it('connects again from the page only at the address it already knew', async () => {
      firefox.granted.add(PATTERN)
      await save({ address: ADDRESS, problem: 'refused_key' })
      const app = background()
      const request = { type: 'pair', code: 'ABCD', address: 'https://evil.test' }

      await app.handle({ from: 'bridge', request }, fromPage())

      expect(makeServer).toHaveBeenCalledExactlyOnceWith(ADDRESS)
      expect((await load()).key).toBe(KEY)
    })

    it('forgets everything on disconnecting, even with the server away', async () => {
      await connected()
      server.disconnect.mockRejectedValue(new Unreachable())

      await background().disconnect()

      expect(server.disconnect).toHaveBeenCalledOnce()
      expect(await load()).toEqual({})
      expect(firefox.calls.unregister).toHaveBeenCalled()
      expect(firefox.granted).not.toContain(PATTERN)
      expect(told().at(-1)).toMatchObject({ type: 'state', connected: false })
    })
  })

  it('leaves no mark on the icon after disconnecting', async () => {
    await connected({ services: { exemplo: { state: 'needs_login', lastSyncAt: null } } })

    await background().disconnect()

    expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '' })
  })

  const run = (patch: Partial<Service> = {}) => background({ services: [fakeService(patch)] })
  const record = async () => (await load()).services?.exemplo
  const failing = (error: Error) => ({ history: () => ({ [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }) }) })

  describe('turning a service on', () => {
    it('looks for the profile and reads nothing before it is confirmed', async () => {
      firefox.granted.add(ORIGIN)
      await connected()
      const history = vi.fn(() => chunks())
      const app = run({ history })

      await app.handle({ from: 'popup', request: { type: 'enable', service: 'exemplo' } }, fromPopup)
      await app.finishEnabling()

      expect((await app.status()).services[0]).toMatchObject({ on: false, found: 'Perfil Um' })
      expect(history).not.toHaveBeenCalled()
      expect(server.sendPart).not.toHaveBeenCalled()
      expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '!' })

      await app.handle({ from: 'popup', request: { type: 'confirm', service: 'exemplo' } }, fromPopup)
      await app.sync(true)

      expect(parts[0]).toMatchObject({ service: 'exemplo', profile: SESSION.profile, language: 'pt-BR' })
      expect(parts.at(-1)).toMatchObject({ last: true, viewings: [] })
      expect((await app.status()).services[0]).toMatchObject({ on: true, profile: 'Perfil Um' })
    })

    it('offers the login when there is no session', async () => {
      firefox.granted.add(ORIGIN)
      await connected()
      const app = run({ check: () => Promise.reject(new NeedsLogin()) })

      await app.handle({ from: 'popup', request: { type: 'enable', service: 'exemplo' } }, fromPopup)
      await app.finishEnabling()

      expect((await app.status()).services[0]).toMatchObject({ turning: true, checking: false, state: 'needs_login' })
    })

    it('gives up without the permission, never looking', async () => {
      await connected()
      const check = vi.fn(async () => SESSION)
      const app = run({ check })

      await app.handle({ from: 'popup', request: { type: 'enable', service: 'exemplo' } }, fromPopup)
      await app.finishEnabling()

      expect(check).not.toHaveBeenCalled()
      expect((await app.status()).services[0]).toMatchObject({ on: false, turning: false })
    })

    it('stops everything on turning off', async () => {
      await turnedOn()
      const app = run()

      await app.handle({ from: 'popup', request: { type: 'turn-off', service: 'exemplo' } }, fromPopup)

      expect((await app.status()).services[0]).toMatchObject({ on: false, turning: false })
      expect(firefox.granted).not.toContain(ORIGIN)
      await app.sync(true)
      expect(server.sendPart).not.toHaveBeenCalled()
    })

    it('stays on when the browser is connected again', async () => {
      await turnedOn()
      await save({ key: undefined, problem: 'refused_key' })
      const app = run()

      await app.pair(ADDRESS, 'ABCD')

      expect((await app.status()).services[0]).toMatchObject({ on: true })
    })

    it('is turned off when the browser is connected to another address', async () => {
      await turnedOn()
      await save({ key: undefined, problem: 'refused_key' })
      firefox.granted.add('https://outro.test/*')
      const app = background()

      await app.pair('https://outro.test', 'ABCD')
      await app.sync(true)

      expect(await load()).toMatchObject({ address: 'https://outro.test', key: KEY })
      expect((await app.status()).services[0]).toMatchObject({ on: false, turning: false, profile: null })
      expect(firefox.granted.has(ORIGIN)).toBe(false)
      expect(server.sendPart).not.toHaveBeenCalled()
    })

    it('stays on when connecting to another address fails', async () => {
      await turnedOn()
      await save({ key: undefined, problem: 'refused_key' })
      firefox.granted.add('https://outro.test/*')
      server.pair.mockRejectedValueOnce(new Unreachable())
      const app = background()

      await app.pair('https://outro.test', 'ABCD')

      expect(await load()).toMatchObject({ address: ADDRESS, setup: ON })
    })

    it('turns off a service whose permission Firefox took back', async () => {
      await connected({ setup: ON })
      const app = run()

      await app.sync(true)

      expect((await app.status()).services[0]).toMatchObject({ on: false })
    })
  })

  describe('sync', () => {
    it('sends what was read, with progress on the page', async () => {
      await turnedOn()
      server.stoppedAt.mockResolvedValue('2026-12-01T00:00:00Z')
      const history = vi.fn(() => chunks([viewing(1), viewing(2)], [viewing(3)]))

      await run({ history }).sync(true)

      expect(server.stoppedAt).toHaveBeenCalledWith('exemplo', SESSION.profile)
      expect(history).toHaveBeenCalledWith(SESSION, expect.objectContaining({ since: '2026-12-01T00:00:00Z' }))
      expect(parts.map((part) => [part.viewings.length, part.last])).toEqual([
        [3, false],
        [0, true],
      ])
      expect(told()).toContainEqual({ type: 'progress', service: 'exemplo', read: 2 })
      expect(told()).toContainEqual({ type: 'progress', service: 'exemplo', read: 3 })
      expect(told()).toContainEqual({ type: 'done', ok: true })
      expect(await record()).toMatchObject({ state: 'ok', lastSyncAt: '2026-12-23T12:00:00.000Z' })
    })

    it('tells only the pages of the connected address', async () => {
      await turnedOn()

      await run().sync(true)

      expect(new Set(firefox.said.map((one) => one.tab))).toEqual(new Set([1]))
    })

    it('runs one at a time', async () => {
      await turnedOn()
      const app = run()

      await Promise.all([app.sync(true), app.sync(true)])

      expect(parts.filter((part) => part.last)).toHaveLength(1)
    })

    it('splits a long history in parts of one sync', async () => {
      await turnedOn()
      const many = Array.from({ length: 450 }, (_, number) => viewing(number))

      await run({ history: () => chunks(many) }).sync(true)

      expect(parts.map((part) => [part.viewings.length, part.last])).toEqual([
        [200, false],
        [200, false],
        [50, false],
        [0, true],
      ])
      expect(new Set(parts.map((part) => part.sync_id)).size).toBe(1)
    })

    it('tries a part again when the connection drops', async () => {
      await turnedOn()
      server.sendPart.mockRejectedValueOnce(new Unreachable())

      await run().sync(true)

      expect(server.sendPart).toHaveBeenCalledTimes(3)
      expect(told()).toContainEqual({ type: 'done', ok: true })
    })

    it('asks again when the server answers 500', async () => {
      await turnedOn()
      server.stoppedAt.mockRejectedValueOnce(new Rejected(500, ''))
      server.sendPart.mockRejectedValueOnce(new Rejected(503, ''))

      await run().sync(true)

      expect(server.sendPart).toHaveBeenCalledTimes(3)
      expect(told()).toContainEqual({ type: 'done', ok: true })
    })

    it('does not end the sync with a Shelfaware that refuses every numbered episode', async () => {
      await turnedOn()
      server.sendPart.mockImplementation(async (part: Part) => {
        parts.push(part)
        return { new: 1, repeated: 0, refused: [1, 2] }
      })
      const episode = { ...viewing(2), kind: 'episode' as const, season: 1, episode: 1, season_size: 8 }
      const app = run({ history: () => chunks([viewing(1), episode, episode]) })

      await app.sync(true)

      expect(parts.map((part) => part.last)).toEqual([false])
      expect(await app.status()).toMatchObject({ problem: 'outdated' })
      expect((await record())?.lastSyncAt).toBeNull()
    })

    it('stops too when the episodes refused are told by their day', async () => {
      await turnedOn()
      server.sendPart.mockImplementation(async (part: Part) => {
        parts.push(part)
        return { new: 0, repeated: 0, refused: [0] }
      })
      const episode = { ...viewing(2), kind: 'episode' as const, air_date: '2025-04-06' }
      const app = run({ history: () => chunks([episode]) })

      await app.sync(true)

      expect(await app.status()).toMatchObject({ problem: 'outdated' })
    })

    it('goes on when only one of the episodes is refused', async () => {
      await turnedOn()
      server.sendPart.mockImplementation(async (part: Part) => {
        parts.push(part)
        return { new: 1, repeated: 0, refused: part.viewings.length ? [0] : [] }
      })
      const episode = { ...viewing(2), kind: 'episode' as const, season: 1, episode: 1, season_size: 8 }

      await run({ history: () => chunks([episode, episode]) }).sync(true)

      expect(parts.at(-1)).toMatchObject({ last: true })
    })

    it('erases a refused key, stops and shows a mark', async () => {
      await turnedOn()
      server.stoppedAt.mockRejectedValue(new Refused())
      const app = run()

      await app.sync(true)

      expect(await app.status()).toMatchObject({ connected: false, problem: 'refused_key', address: ADDRESS })
      expect((await load()).key).toBeUndefined()
      expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '!' })
    })

    it('reads nothing with another profile active', async () => {
      await turnedOn()
      const history = vi.fn(() => chunks([viewing(1)]))

      await run({ check: async () => ({ ...SESSION, profile: 'outro' }), history }).sync(true)

      expect(history).not.toHaveBeenCalled()
      expect(server.sendPart).not.toHaveBeenCalled()
      expect(server.report).toHaveBeenCalledWith('exemplo', SESSION.profile, 'other_profile')
    })

    it('tells the page and the server when a service needs a new login', async () => {
      await turnedOn()

      await run({ check: () => Promise.reject(new NeedsLogin()) }).sync(true)

      expect(server.report).toHaveBeenCalledWith('exemplo', SESSION.profile, 'needs_login')
      expect(told()).toContainEqual({ type: 'needs-login', service: 'exemplo' })
      expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '!' })
    })

    it.each([
      [new Changed(), 'changed'],
      [new ServiceRefused(), 'refused'],
    ])('says why the service failed (%#)', async (error, state) => {
      await turnedOn()

      await run(failing(error)).sync(true)

      expect(await record()).toMatchObject({ state })
      expect(server.report).toHaveBeenCalledWith('exemplo', SESSION.profile, state)
      expect(server.sendPart).not.toHaveBeenCalled()
      expect(told()).toContainEqual({ type: 'done', ok: false })
    })

    it('does not tell the server about no internet, and tries again within the hour', async () => {
      await turnedOn()

      await run(failing(new Offline())).sync(false)

      expect(await record()).toMatchObject({ state: 'offline' })
      expect((await record())?.triedAt).toBeUndefined()
      expect(server.report).not.toHaveBeenCalled()
    })

    it('does not look for the service with the server away', async () => {
      await turnedOn()
      server.stoppedAt.mockRejectedValue(new Unreachable())
      const check = vi.fn(async () => SESSION)

      await run({ check }).sync(true)

      expect(check).not.toHaveBeenCalled()
    })

    it('cancels without ending the sync, and does not start the first one again by itself', async () => {
      await turnedOn()
      let app: ReturnType<typeof background>
      const history = vi.fn(async function* () {
        yield Array.from({ length: 250 }, (_, number) => viewing(number))
        app.cancel()
        yield [viewing(999)]
      })
      app = run({ history })

      await app.sync(true)

      expect(parts.map((part) => part.last)).toEqual([false])
      expect(await record()).toMatchObject({ state: 'ok', lastSyncAt: null, paused: true })
      clock += 48 * HOUR
      await app.tick()
      expect(history).toHaveBeenCalledOnce()
    })
  })

  describe('schedule', () => {
    it.each([
      [23, 0],
      [25, 1],
    ])('after %i hours, syncs %i time(s)', async (hours, times) => {
      const at = clock - hours * HOUR
      await turnedOn({ lastRunAt: at, services: { exemplo: { state: 'ok', lastSyncAt: null, triedAt: at } } })

      await run().tick()

      expect(parts.filter((part) => part.last)).toHaveLength(times)
    })

    it('opening the page does not sync a service twice a day', async () => {
      const at = clock - 7 * HOUR
      await turnedOn({ lastRunAt: at, services: { exemplo: { state: 'ok', lastSyncAt: null, triedAt: at } } })

      await run().handle({ from: 'bridge', request: { type: 'hello' } }, fromPage())

      await vi.waitFor(() => expect(server.stoppedAt).toHaveBeenCalled())
      await vi.waitFor(() => expect(told()).toContainEqual({ type: 'done', ok: true }))
      expect(server.sendPart).not.toHaveBeenCalled()
    })

    it('waits for the next day after a refusal, even when asked', async () => {
      await turnedOn()
      const history = vi.fn(failing(new ServiceRefused()).history)
      const app = run({ history })

      await app.sync(true)
      clock += HOUR
      await app.sync(true)

      expect(history).toHaveBeenCalledOnce()
      clock += 24 * HOUR
      await app.sync(true)
      expect(history).toHaveBeenCalledTimes(2)
    })

    it('after three days of refusals, only when asked', async () => {
      await turnedOn()
      const history = vi.fn(failing(new ServiceRefused()).history)
      const app = run({ history })

      for (let day = 0; day < 4; day++) {
        await app.tick()
        clock += 25 * HOUR
      }

      expect(history).toHaveBeenCalledTimes(3)
      await app.sync(true)
      expect(history).toHaveBeenCalledTimes(4)
    })

    it('with no service on, still shows it is alive', async () => {
      await connected()

      await run().tick()

      expect(server.stoppedAt).toHaveBeenCalledExactlyOnceWith('exemplo', '')
      expect(server.sendPart).not.toHaveBeenCalled()
      expect((await load()).lastRunAt).toBe(clock)
    })

    it('tries again soon when the server was away', async () => {
      await turnedOn()
      server.stoppedAt.mockRejectedValue(new Unreachable())

      await run().tick()

      expect(await load()).toMatchObject({ key: KEY, problem: 'unreachable' })
      expect((await load()).lastRunAt).toBeUndefined()
    })
  })

  describe('the login window', () => {
    const open = async (app: ReturnType<typeof background>) => {
      await app.handle({ from: 'bridge', request: { type: 'open-login', service: 'exemplo' } }, fromPage())
    }

    it('opens the real page, closes after the login and the sync goes on', async () => {
      await turnedOn()
      const app = run()

      await open(app)
      await app.pageLoaded(7, 'https://exemplo.test/login')

      expect(firefox.calls.openWindow).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'https://exemplo.test/login', type: 'popup' }),
      )
      expect(firefox.calls.closeWindow).not.toHaveBeenCalled()

      await app.pageLoaded(7, 'https://exemplo.test/browse')

      expect(firefox.calls.closeWindow).toHaveBeenCalledWith(7)
      await vi.waitFor(() => expect(server.sendPart).toHaveBeenCalled())
    })

    it('stays open with another profile', async () => {
      await turnedOn()
      const app = run({ check: async () => ({ ...SESSION, profile: 'outro' }) })

      await open(app)
      await app.pageLoaded(7, 'https://exemplo.test/browse')

      expect(firefox.calls.closeWindow).not.toHaveBeenCalled()
    })

    it('ignores other windows', async () => {
      await turnedOn()
      const app = run()

      await open(app)
      await app.pageLoaded(8, 'https://exemplo.test/browse')

      expect(firefox.calls.closeWindow).not.toHaveBeenCalled()
    })

    it('does nothing when closed without signing in', async () => {
      await turnedOn()
      const app = run()

      await open(app)
      await app.windowClosed(7)

      expect(await loginWindow.get()).toBeUndefined()
      expect(server.sendPart).not.toHaveBeenCalled()
    })

    it('is not opened for a service without permission', async () => {
      await connected()

      await open(run())

      expect(firefox.calls.openWindow).not.toHaveBeenCalled()
    })
  })

  describe('strangers', () => {
    it.each([
      ['another extension', 'bridge', { id: 'other@example', url: `${ADDRESS}/app/`, tab: { id: 1 } }],
      ['another port', 'bridge', fromPage('http://127.0.0.1:5173/app/')],
      ['another site', 'bridge', fromPage('https://evil.test/app/')],
      ['a page posing as the window', 'popup', fromPage()],
      ['a page without a tab', 'bridge', { id: 'extension@shelfaware', url: `${ADDRESS}/app/` }],
    ])('ignores %s', async (_, from, who) => {
      await connected()

      const answer = await background().handle({ from, request: { type: 'sync' } }, sender(who))

      expect(answer).toBeUndefined()
      expect(makeServer).not.toHaveBeenCalled()
    })

    it('does not let the page do what only the window does', async () => {
      await connected()

      await background().handle({ from: 'bridge', request: { type: 'disconnect' } }, fromPage())

      expect((await load()).key).toBe(KEY)
    })

    it('never gives the key to the page', async () => {
      await turnedOn()
      const app = background()

      const answers = [
        await app.handle({ from: 'bridge', request: { type: 'hello' } }, fromPage()),
        await app.handle({ from: 'bridge', request: { type: 'sync' } }, fromPage()),
      ]
      await app.sync(true)

      expect(firefox.said.length).toBeGreaterThan(0)
      expect(JSON.stringify([answers, firefox.said])).not.toContain(KEY)
    })
  })
})
