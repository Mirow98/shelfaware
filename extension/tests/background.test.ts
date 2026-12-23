import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Browser } from 'wxt/browser'
import { Refused, Rejected, Unreachable, type Part, type Server } from '../src/api'
import { createBackground, type Status } from '../src/background'
import { trial } from '../src/services/trial'
import { NeedsLogin, type Service } from '../src/services/types'
import { load, pending, save } from '../src/store'
import { fakeFirefox } from './firefox'

const ADDRESS = 'http://127.0.0.1:8100'
const PATTERN = 'http://127.0.0.1/*'
const KEY = 'chave-secreta'
const HOUR = 60 * 60 * 1000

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
    createBackground({ makeServer, wait: async () => undefined, now: () => clock, ...options })

  async function connected(extra: Parameters<typeof save>[0] = {}) {
    firefox.granted.add(PATTERN)
    await save({ address: ADDRESS, key: KEY, ...extra })
    firefox.tabs.push({ id: 1, url: `${ADDRESS}/app/sincronizacao` }, { id: 2, url: 'http://127.0.0.1:5173/app/' })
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
    await connected({ services: { trial: { state: 'needs_login', lastSyncAt: null } } })

    await background().disconnect()

    expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '' })
  })

  describe('trial sync', () => {
    it('sends invented data as the service "trial", with progress on the page', async () => {
      await connected()

      await background().sync(true)

      expect(parts).toHaveLength(1)
      expect(parts[0]).toMatchObject({ format: 1, service: 'trial', profile: 'teste', last: true })
      expect(parts[0]!.viewings).toHaveLength(3)
      expect(told()).toContainEqual({ type: 'progress', service: 'trial', sent: 3, total: 3 })
      expect(told()).toContainEqual({ type: 'done', ok: true })
      expect(told().at(-1)).toMatchObject({ type: 'state', running: false })
      expect((await load()).services?.trial).toMatchObject({ state: 'ok', lastSyncAt: '2026-12-23T12:00:00.000Z' })
    })

    it('tells only the pages of the connected address', async () => {
      await connected()

      await background().sync(true)

      expect(new Set(firefox.said.map((one) => one.tab))).toEqual(new Set([1]))
    })

    it('runs one at a time', async () => {
      await connected()
      const app = background()

      await Promise.all([app.sync(true), app.sync(true)])

      expect(server.sendPart).toHaveBeenCalledOnce()
    })

    it('splits a long history in parts of one sync', async () => {
      await connected()
      const long: Service = {
        ...trial,
        history: async () => {
          const { viewings } = await trial.history(null)
          return { language: 'pt-BR', viewings: Array.from({ length: 450 }, () => viewings[0]!) }
        },
      }

      await background({ services: [long] }).sync(true)

      expect(parts.map((part) => [part.viewings.length, part.last])).toEqual([
        [200, false],
        [200, false],
        [50, true],
      ])
      expect(new Set(parts.map((part) => part.sync_id)).size).toBe(1)
    })

    it('tries a part again when the connection drops', async () => {
      await connected()
      server.sendPart.mockRejectedValueOnce(new Unreachable())

      await background().sync(true)

      expect(server.sendPart).toHaveBeenCalledTimes(2)
      expect(told()).toContainEqual({ type: 'done', ok: true })
    })

    it('erases a refused key, stops and shows a mark', async () => {
      await connected()
      server.stoppedAt.mockRejectedValue(new Refused())
      const app = background()

      await app.sync(true)

      expect(await app.status()).toMatchObject({ connected: false, problem: 'refused_key', address: ADDRESS })
      expect((await load()).key).toBeUndefined()
      expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '!' })
    })

    it('tells the page and the server when a service needs a new login', async () => {
      await connected()
      const service: Service = { ...trial, check: () => Promise.reject(new NeedsLogin()) }

      await background({ services: [service] }).sync(true)

      expect(server.report).toHaveBeenCalledWith('trial', '', 'needs_login')
      expect(told()).toContainEqual({ type: 'needs-login', service: 'trial' })
      expect(firefox.calls.badge).toHaveBeenLastCalledWith({ text: '!' })
    })
  })

  describe('schedule', () => {
    const automatic: Service = { ...trial, automatic: true }

    it.each([
      [23, 0],
      [25, 1],
    ])('after %i hours, syncs %i time(s)', async (hours, times) => {
      await connected({ lastRunAt: clock - hours * HOUR })

      await background({ services: [automatic] }).tick()

      expect(server.sendPart).toHaveBeenCalledTimes(times)
    })

    it.each([
      [5, 0],
      [7, 1],
    ])('opening the page after %i hours, syncs %i time(s)', async (hours, times) => {
      await connected({ lastRunAt: clock - hours * HOUR })

      await background({ services: [automatic] }).handle({ from: 'bridge', request: { type: 'hello' } }, fromPage())

      await vi.waitFor(() => expect(server.sendPart).toHaveBeenCalledTimes(times))
    })

    it('never sends invented data by itself, but still shows it is alive', async () => {
      await connected()

      await background().tick()

      expect(server.stoppedAt).toHaveBeenCalledOnce()
      expect(server.sendPart).not.toHaveBeenCalled()
      expect((await load()).lastRunAt).toBe(clock)
    })

    it('tries again soon when the server was away', async () => {
      await connected()
      server.stoppedAt.mockRejectedValue(new Unreachable())

      await background().tick()

      expect(await load()).toMatchObject({ key: KEY, problem: 'unreachable' })
      expect((await load()).lastRunAt).toBeUndefined()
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
      await connected()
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
