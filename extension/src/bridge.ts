// A ponte entre a página conectada e o segundo plano. Passa só os pedidos
// conhecidos, e nunca vê a chave.
import { browser } from 'wxt/browser'
import { isAt } from './address'
import { FROM_EXTENSION, PROTOCOL, readPageRequest, type PageRequest } from './protocol'
import { load } from './store'

export function startBridge(page: Window, address = async () => (await load()).address) {
  const here = async () => {
    const known = await address()
    return !!known && isAt(page.location.href, known)
  }
  const post = (message: object, id: string) =>
    page.postMessage({ source: FROM_EXTENSION, protocol: PROTOCOL, id, ...message }, page.location.origin)

  async function ask(request: PageRequest, id: string) {
    if (!(await here())) return
    const answer = await browser.runtime.sendMessage({ from: 'bridge', request }).catch(() => undefined)
    if (answer) post(answer, id)
  }

  page.addEventListener('message', (event) => {
    if (event.source !== page || event.origin !== page.location.origin) return
    const read = readPageRequest(event.data)
    if (read) void ask(read.request, read.id)
  })
  browser.runtime.onMessage.addListener((message: unknown) => {
    const { to, message: said } = (message ?? {}) as { to?: string; message?: object }
    if (to === 'page' && said) void here().then((yes) => yes && post(said, ''))
  })
  // Avisa que chegou: a página pode já estar esperando.
  return ask({ type: 'hello' }, '')
}
