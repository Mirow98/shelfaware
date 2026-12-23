// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { startBridge } from '../src/bridge'
import { FROM_EXTENSION, FROM_PAGE } from '../src/protocol'
import { fakeFirefox } from './firefox'

const settle = () => new Promise((done) => setTimeout(done, 20))
const hello = { source: FROM_PAGE, protocol: 1, id: '7', type: 'hello' }
const state = { type: 'state', connected: true }

/** Uma página que já escutava antes: a ponte só ouve o que se diz nela. */
function pageAt(url: string) {
  const listeners: ((event: unknown) => void)[] = []
  const page = {
    location: new URL(url),
    addEventListener: (_: string, listener: (event: unknown) => void) => listeners.push(listener),
    postMessage: vi.fn(),
  }
  const say = async (data: unknown, from: { source?: unknown; origin?: string } = {}) => {
    for (const listener of listeners) {
      listener({ data, source: page, origin: page.location.origin, ...from })
    }
    await settle()
  }
  return { page, say, window: page as unknown as Window }
}

describe('bridge', () => {
  let firefox: ReturnType<typeof fakeFirefox>
  const send = vi.fn()

  beforeEach(() => {
    firefox = fakeFirefox()
    send.mockReset().mockResolvedValue(state)
    Object.assign(firefox.browser.runtime, { sendMessage: send })
  })

  const bridged = async (url: string, address = 'http://127.0.0.1:8100') => {
    const at = pageAt(url)
    await startBridge(at.window, async () => address)
    return at
  }

  it('says it arrived, and answers the page only at its own origin', async () => {
    const { page } = await bridged('http://127.0.0.1:8100/app/')

    expect(send).toHaveBeenCalledWith({ from: 'bridge', request: { type: 'hello' } })
    expect(page.postMessage).toHaveBeenCalledWith(
      { source: FROM_EXTENSION, protocol: 1, id: '', ...state },
      'http://127.0.0.1:8100',
    )
  })

  it('passes on a known request and nothing else that came with it', async () => {
    const { say } = await bridged('http://127.0.0.1:8100/app/')
    send.mockClear()

    await say({ ...hello, type: 'pair', code: 'ABCD', address: 'https://evil.test' })

    expect(send).toHaveBeenCalledExactlyOnceWith({ from: 'bridge', request: { type: 'pair', code: 'ABCD' } })
  })

  it('ignores another frame, another origin and unknown requests', async () => {
    const { say } = await bridged('http://127.0.0.1:8100/app/')
    send.mockClear()

    await say(hello, { source: {} })
    await say(hello, { origin: 'https://evil.test' })
    await say({ ...hello, type: 'disconnect' })

    expect(send).not.toHaveBeenCalled()
  })

  it('does nothing on the same machine at another port', async () => {
    const { page, say } = await bridged('http://127.0.0.1:5173/app/')

    await say(hello)
    for (const listener of [{ to: 'page', message: state }]) {
      await firefox.browser.runtime.onMessage.trigger(listener, {} as never, () => undefined)
    }
    await settle()

    expect(send).not.toHaveBeenCalled()
    expect(page.postMessage).not.toHaveBeenCalled()
  })

  it('hands over what the background tells', async () => {
    const { page } = await bridged('http://127.0.0.1:8100/app/')
    page.postMessage.mockClear()

    await firefox.browser.runtime.onMessage.trigger({ to: 'page', message: { type: 'done', ok: true } }, {} as never, () => undefined)
    await settle()

    expect(page.postMessage).toHaveBeenCalledExactlyOnceWith(
      { source: FROM_EXTENSION, protocol: 1, id: '', type: 'done', ok: true },
      'http://127.0.0.1:8100',
    )
  })
})
