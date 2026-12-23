// O endereço da instância: como foi digitado, onde a ponte pode falar e que
// permissão pedir ao Firefox.

const LOCAL = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/

/** O computador onde o Firefox roda. */
const isLocalHost = (hostname: string) => LOCAL.test(hostname)

/** Sem a tela do app e sem barra no fim: ".../base/app/sincronizacao" → ".../base". */
const basePath = (pathname: string) => pathname.replace(/\/app(\/.*)?$/, '').replace(/\/+$/, '')

/**
 * O endereço a partir do que foi digitado ou da aba aberta; `null` se não serve.
 * Sem "http://" nem "https://", vale https, menos neste computador.
 */
export function readAddress(typed: string): string | null {
  const text = typed.trim()
  if (!text) return null
  let url: URL
  try {
    url = new URL(text.includes('://') ? text : `https://${text}`)
    if (!text.includes('://') && isLocalHost(url.hostname)) url = new URL(`http://${text}`)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
  return url.origin + basePath(url.pathname)
}

/** `false` quando o histórico iria sem proteção por uma rede. */
export function isProtected(address: string): boolean {
  const url = new URL(address)
  return url.protocol === 'https:' || isLocalHost(url.hostname)
}

/** A permissão a pedir. Os padrões do Firefox não têm porta. */
export function originPattern(address: string): string {
  const url = new URL(address)
  return `${url.protocol}//${url.hostname}/*`
}

/** A página é desta instância: mesmo endereço inteiro, porta inclusive. */
export function isAt(page: string, address: string): boolean {
  try {
    const url = new URL(page)
    const base = new URL(address)
    const path = base.pathname.replace(/\/+$/, '')
    return url.origin === base.origin && (url.pathname === path || url.pathname.startsWith(`${path}/`))
  } catch {
    return false
  }
}
