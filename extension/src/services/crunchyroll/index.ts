// O Crunchyroll (spec 0022): pede um passe com a sessão do navegador e só lê o
// nome do perfil e o histórico. O passe fica na memória e só vai para ele.
// Adaptado de Universal Trakt Scrobbler (MIT), ver NOTICE.md.
import { deviceId } from '../../store'
import { digest } from '../digest'
import { serialRequests, type Options, type Request } from '../requests'
import { Changed, NeedsLogin, OtherProfile, type History, type Service, type Session } from '../types'
import { readHistory } from './parse'

export const CRUNCHYROLL = 'https://www.crunchyroll.com'
export const PAGE_SIZE = 100
/** O nome com que o aparelho aparece na conta. */
export const DEVICE_NAME = 'Shelfaware'
/** O identificador do player web do Crunchyroll: público, e sem segredo. */
const CLIENT = 'bm9haWhkZXZtXzZpeWcwYThsMHE6'
/** Os nomes em inglês: o catálogo nem sempre tem os de anime em português. */
const LANGUAGE = 'en-US'
/** Um item continuado dias depois muda de data: relê o fim do que já foi. */
const OVERLAP = 2 * 24 * 60 * 60 * 1000
/** Contra uma paginação que nunca acaba. */
const MAX_PAGES = 500
/** Pede outro antes de o passe vencer. */
const MARGIN = 30_000

const signedOut = (url: string) => /^\/([a-z]{2}(-[a-z]{2})?\/)?login/i.test(new URL(url).pathname)

export const crunchyrollRequests = (options: Options = {}) =>
  serialRequests(CRUNCHYROLL, {
    ...options,
    // A barreira do Cloudflare vem como página, onde só se espera JSON.
    blocked: (text) => text.trimStart().startsWith('<') && /cloudflare|just a moment|cf-chl/i.test(text),
  })

type Pass = { token: string; account: string; profile: string; until: number }

type Loose = Record<string, unknown>

function read(body: string): Loose {
  try {
    const value: unknown = JSON.parse(body)
    return typeof value === 'object' && value !== null ? (value as Loose) : {}
  } catch {
    return {}
  }
}

/** Vai para um endereço: só o que um identificador tem. */
const id = (value: unknown) => (typeof value === 'string' && /^[\w-]{1,64}$/.test(value) ? value : '')

export function crunchyroll(
  request: Request = crunchyrollRequests(),
  { device = deviceId, now = Date.now }: { device?: () => Promise<string>; now?: () => number } = {},
): Service {
  // Nunca é guardado em disco, mostrado ou enviado a outro lugar.
  let pass: Pass | null = null

  async function askPass(signal?: AbortSignal): Promise<Pass> {
    const body = new URLSearchParams({
      device_id: await device(),
      device_type: DEVICE_NAME,
      grant_type: 'etp_rt_cookie',
    })
    const answer = await request(
      '/auth/v1/token',
      {
        method: 'POST',
        headers: { Authorization: `Basic ${CLIENT}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      },
      signal,
    )
    // O resto da resposta, como o token de renovação, não é lido.
    const { access_token, account_id, profile_id, expires_in, error } = read(answer.text)
    // Outro identificador do player: entrar de novo não resolveria.
    if (answer.status === 400 && error !== 'invalid_client') throw new NeedsLogin()
    const account = id(account_id)
    if (answer.status !== 200 || typeof access_token !== 'string' || !access_token || !account) throw new Changed()
    const seconds = typeof expires_in === 'number' ? expires_in : 0
    return { token: access_token, account, profile: id(profile_id) || account, until: now() + seconds * 1000 - MARGIN }
  }

  const authorized = (path: string, held: Pass, signal?: AbortSignal) =>
    request(path, { headers: { Authorization: `Bearer ${held.token}` } }, signal)

  async function check(signal?: AbortSignal): Promise<Session> {
    pass = await askPass(signal)
    const answer = await authorized('/accounts/v1/me/profile', pass, signal)
    if (answer.status !== 200) throw new Changed()
    // Só o nome: a resposta traz também o e-mail, que fica onde está.
    const { profile_name, username } = read(answer.text)
    const name = [profile_name, username].find(
      (one): one is string => typeof one === 'string' && !!one.trim() && !one.includes('@'),
    )
    return {
      name: name?.trim() ?? 'Crunchyroll',
      guid: pass.profile,
      profile: await digest(pass.profile),
      language: LANGUAGE,
    }
  }

  async function* history(session: Session, { since, signal }: History) {
    const stop = since ? Date.parse(since) - OVERLAP : 0
    const seen = new Set<string>()
    let held = pass

    // Um passe novo é do perfil que está ativo agora, que pode ser outro.
    async function renew() {
      held = await askPass(signal)
      if (held.profile !== session.guid) throw new OtherProfile()
      return held
    }

    async function page(number: number) {
      let current = held && held.profile === session.guid && now() < held.until ? held : await renew()
      const path = () =>
        `/content/v2/${current.account}/watch-history?page=${number}&page_size=${PAGE_SIZE}&locale=${LANGUAGE}`
      let answer
      try {
        answer = await authorized(path(), current, signal)
      } catch (error) {
        if (!(error instanceof NeedsLogin)) throw error
        current = await renew()
        answer = await authorized(path(), current, signal)
      }
      if (answer.status !== 200) throw new Changed()
      return readHistory(answer.text)
    }

    try {
      for (let number = 1; number <= MAX_PAGES; number++) {
        const { items, next } = await page(number)
        const fresh = items.filter((item) => !seen.has(item.key))
        if (!fresh.length) return
        for (const item of fresh) seen.add(item.key)
        const wanted = fresh.filter((item) => item.date >= stop)
        const viewings = wanted.flatMap((item) => (item.viewing ? [item.viewing] : []))
        if (viewings.length) yield viewings
        if (wanted.length < fresh.length || (!next && items.length < PAGE_SIZE)) return
      }
    } finally {
      pass = null
    }
  }

  return {
    id: 'crunchyroll',
    name: 'Crunchyroll',
    origin: `${CRUNCHYROLL}/*`,
    loginUrl: `${CRUNCHYROLL}/login`,
    signedIn: (url) => url.startsWith(`${CRUNCHYROLL}/`) && !signedOut(url),
    check,
    history,
  }
}
