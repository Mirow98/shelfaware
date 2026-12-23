// Os pedidos à Netflix: um de cada vez, com um segundo entre eles, sempre no
// mesmo endereço. Os cookies quem anexa é o Firefox; a extensão não os vê.
import { NeedsLogin, Offline, ServiceRefused } from '../types'

export const NETFLIX = 'https://www.netflix.com'
export const GAP = 1_000
const TIMEOUT = 30_000

type Options = { wait?: (ms: number) => Promise<void>; now?: () => number }

export function netflixRequests({
  wait = (ms) => new Promise<void>((done) => setTimeout(done, ms)),
  now = Date.now,
}: Options = {}) {
  let queue: Promise<unknown> = Promise.resolve()
  let free = 0

  async function send(path: string, init: RequestInit, signal?: AbortSignal) {
    const early = free - now()
    if (early > 0) await wait(early)
    signal?.throwIfAborted()
    const limit = AbortSignal.timeout(TIMEOUT)
    let answer: Response
    let text: string
    try {
      answer = await fetch(`${NETFLIX}${path}`, {
        ...init,
        credentials: 'include',
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
      })
      text = await answer.text()
    } catch {
      signal?.throwIfAborted()
      throw new Offline()
    } finally {
      free = now() + GAP
    }
    // Recusou: parar já, sem tentar contornar.
    if (answer.status === 429 || answer.status === 403) throw new ServiceRefused()
    if (answer.status === 401) throw new NeedsLogin()
    if (answer.status >= 500) throw new Offline()
    return { status: answer.status, url: answer.url, text }
  }

  return (path: string, init: RequestInit = {}, signal?: AbortSignal) => {
    const mine = queue.then(() => send(path, init, signal))
    queue = mine.catch(() => undefined)
    return mine
  }
}

export type Request = ReturnType<typeof netflixRequests>
