// Quem está logado, lido da página de atividade da própria Netflix.
// Adaptado de Universal Trakt Scrobbler (MIT), ver NOTICE.md.
import { Changed, NeedsLogin, type Session } from '../types'

export const signedOut = (url: string) => /^\/([a-z]{2}(-[a-z]{2})?\/)?login/i.test(new URL(url).pathname)

/** A página traz textos de JavaScript, com os escapes dele. */
function decode(text: string) {
  return text.replace(/\\(x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|[\s\S])/g, (_, what: string) => {
    if (what.length > 1) return String.fromCharCode(parseInt(what.slice(1), 16))
    return { n: '\n', r: '\r', t: '\t' }[what] ?? what
  })
}

const field = (block: string, name: string) => {
  const found = new RegExp(`"${name}":"((?:[^"\\\\]|\\\\.)*)"`).exec(block)
  return found ? decode(found[1]!) : ''
}

export async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, '0')).join('')
}

export async function readSession(page: { url: string; text: string }): Promise<Session> {
  if (signedOut(page.url)) throw new NeedsLogin()
  const start = page.text.indexOf('"userInfo":{"data":{')
  if (start < 0) throw new Changed()
  const block = page.text.slice(start, start + 4_000)
  const name = field(block, 'name')
  // Sem perfil escolhido, ou conta sem assinatura: a janela mostra o motivo.
  if (!name) throw new NeedsLogin()
  const guid = field(block, 'userGuid')
  if (!guid) throw new Changed()
  const language = /<html[^>]*\slang="([A-Za-z]{2,3}(-[A-Za-z0-9]{2,4})?)"/.exec(page.text)?.[1]
  return { name, guid, profile: await digest(guid), language: language ?? 'en-US' }
}
