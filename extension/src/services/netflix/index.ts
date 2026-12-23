// A Netflix (spec 0009): só lê o histórico, os detalhes das séries e a página
// que diz quem está logado.
import { type History, type Service, type Session } from '../types'
import { readHistory, readSeries, viewing, type Episode, type Item } from './parse'
import { NETFLIX, netflixRequests, type Request } from './requests'
import { readSession, signedOut } from './session'

/** O que uma página devolveu na sondagem; pedir mais poderia pular itens. */
export const PAGE_SIZE = 20
/** Um item continuado dias depois muda de data: relê o fim do que já foi. */
const OVERLAP = 2 * 24 * 60 * 60 * 1000
/** Contra uma paginação que nunca acaba. */
const MAX_PAGES = 2_000

const HISTORY = '/api/aui/pathEvaluator/web/%5E2.0.0?method=call&falcor_server=0.1.0'
const ROUTING = '{"path":"/nq/aui/endpoint/%5E1.0.0-web/pathEvaluator","control_tag":"auinqweb"}'

export function netflix(request: Request = netflixRequests()): Service {
  const check = async (signal?: AbortSignal) => readSession(await request('/settings/viewed/', {}, signal))

  async function page(session: Session, number: number, signal: AbortSignal) {
    const path = JSON.stringify(['aui', 'viewingActivity', number, PAGE_SIZE])
    const answer = await request(
      `${HISTORY}&callPath=${encodeURIComponent(path)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-netflix.request.routing': ROUTING },
        body: `param=${encodeURIComponent(JSON.stringify({ guid: session.guid }))}`,
      },
      signal,
    )
    return readHistory(answer.text, number)
  }

  async function episodes(series: number, language: string, signal: AbortSignal) {
    const path = `/nq/website/memberapi/release/metadata?languages=${language}&movieid=${series}`
    const answer = await request(path, {}, signal)
    return answer.status === 200 ? readSeries(answer.text) : null
  }

  async function* history(session: Session, { since, signal }: History) {
    const stop = since ? Date.parse(since) - OVERLAP : 0
    const seen = new Set<string>()
    // Um pedido por série em cada sincronização.
    const known = new Map<number, Map<number, Episode> | null>()

    async function described(item: Item) {
      if (item.series === undefined) return viewing(item)
      if (!known.has(item.series)) known.set(item.series, await episodes(item.series, session.language, signal))
      return viewing(item, known.get(item.series)?.get(item.movieID))
    }

    for (let number = 0; number < MAX_PAGES; number++) {
      const items = await page(session, number, signal)
      const fresh = items.filter((item) => !seen.has(`${item.movieID} ${item.date}`))
      if (!fresh.length) return
      const wanted = fresh.filter((item) => item.date >= stop)
      const viewings = []
      for (const item of wanted) viewings.push(await described(item))
      for (const item of fresh) seen.add(`${item.movieID} ${item.date}`)
      if (viewings.length) yield viewings
      if (wanted.length < fresh.length) return
    }
  }

  return {
    id: 'netflix',
    name: 'Netflix',
    origin: `${NETFLIX}/*`,
    loginUrl: `${NETFLIX}/login`,
    signedIn: (url) => url.startsWith(`${NETFLIX}/`) && !signedOut(url),
    check,
    history,
  }
}
