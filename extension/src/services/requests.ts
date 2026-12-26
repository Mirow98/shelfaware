// Os pedidos a um serviço: um de cada vez, com um segundo entre eles, sempre no
// mesmo endereço. Os cookies quem anexa é o Firefox; a extensão não os vê.
import { NeedsLogin, Offline, ServiceRefused } from './types'

export const GAP = 1_000
const TIMEOUT = 30_000

export type Options = {
  wait?: (ms: number) => Promise<void>
  now?: () => number
}

type Service = Options & {
  /** Uma resposta que é uma barreira contra robôs, qualquer que seja o número. */
  blocked?: (text: string) => boolean
}

export function serialRequests(
  base: string,
  { wait = (ms) => new Promise<void>((done) => setTimeout(done, ms)), now = Date.now, blocked }: Service = {},
) {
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
      answer = await fetch(`${base}${path}`, {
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
    if (answer.status === 429 || answer.status === 403 || blocked?.(text)) throw new ServiceRefused()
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

export type Request = ReturnType<typeof serialRequests>
