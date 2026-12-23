// A Netflix, com respostas inventadas no formato das de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Viewing } from '../src/api'
import { netflix } from '../src/services/netflix'
import { netflixRequests } from '../src/services/netflix/requests'
import { digest } from '../src/services/netflix/session'
import { Changed, NeedsLogin, Offline, ServiceRefused, type Session } from '../src/services/types'

const DAY = 24 * 60 * 60 * 1000
const NOON = Date.parse('2026-12-23T12:00:00Z')
const SESSION: Session = { profile: 'resumo', name: 'Perfil Um', language: 'pt-BR', guid: 'GUID-1' }

const page = (info: string, lang = 'pt-BR') =>
  `<!DOCTYPE html><html lang="${lang}"><script>netflix.reactContext = {"models":{"userInfo":{"data":{${info}}}}}</script></html>`
// Como a Netflix escreve: com os escapes de JavaScript.
const PROFILE = page(String.raw`"name":"Jos\xE9 \u0026 Ana","userGuid":"GUID-1","authURL":"a\x2Fb"`)

const movie = (number: number, date = NOON - number * DAY) => ({ movieID: number, date, title: `Filme ${number}` })
const episode = (id: number, series = 900, date = NOON) => ({
  movieID: id,
  date,
  title: `Capítulo ${id}`,
  series,
  seriesTitle: 'Série Inventada',
  episodeTitle: `Capítulo ${id}`,
})
const history = (items?: object[]) =>
  JSON.stringify({ jsonGraph: { aui: { viewingActivity: { value: items ? { viewedItems: items } : {} } } } })

const show = (season: object, video: object = {}) =>
  JSON.stringify({ video: { type: 'show', title: 'Série Inventada', ...video, seasons: [season] } })
const SEASON = {
  seq: 2,
  title: 'Temporada 2',
  episodes: [
    { id: 11, seq: 1, title: 'O começo', runtime: 1000, bookmark: { offset: 505 } },
    { id: 12, seq: 2, title: 'O meio', runtime: 1000, creditsOffset: 900, bookmark: { offset: 920 } },
    { id: 13, seq: 3, title: 'O fim', runtime: 1000, bookmark: { offset: 0 } },
  ],
}

type Call = { url: URL; init: RequestInit }

describe('Netflix', () => {
  let calls: Call[]
  let pages: object[][]
  let series: Record<string, string>
  const answer = vi.fn<(call: Call) => { status?: number; body: string; url?: string }>()

  beforeEach(() => {
    calls = []
    pages = []
    series = {}
    answer.mockReset().mockImplementation(({ url, init }) => {
      if (url.pathname === '/settings/viewed/') return { body: PROFILE }
      if (url.pathname.startsWith('/api/aui/pathEvaluator/')) {
        const number = (JSON.parse(url.searchParams.get('callPath')!) as number[])[2]!
        expect(init.method).toBe('POST')
        return { body: history(pages[number]) }
      }
      const found = series[url.searchParams.get('movieid')!]
      return found ? { body: found } : { status: 404, body: '' }
    })
    vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
      const call = { url: new URL(address), init }
      calls.push(call)
      const { status = 200, body, url = address } = answer(call)
      return { status, url, text: async () => body }
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const service = () => netflix(netflixRequests({ wait: async () => undefined }))

  async function read(since: string | null = null, signal = new AbortController().signal) {
    const all: Viewing[] = []
    for await (const chunk of service().history(SESSION, { since, signal })) all.push(...chunk)
    return all
  }
  const asked = (part: string) => calls.filter((call) => call.url.pathname.includes(part)).length

  describe('who is signed in', () => {
    it('gives the active profile, with its identifier only as a digest', async () => {
      const session = await service().check()

      expect(session).toEqual({
        name: 'José & Ana',
        guid: 'GUID-1',
        profile: await digest('GUID-1'),
        language: 'pt-BR',
      })
      expect(session.profile).toMatch(/^[0-9a-f]{64}$/)
    })

    it.each([
      ['sent to the login', { body: '<html></html>', url: 'https://www.netflix.com/br/login?nextpage=x' }],
      ['without a profile', { body: page('"name":""') }],
      ['refused as unknown', { status: 401, body: '' }],
    ])('asks for the login when %s', async (_, said) => {
      answer.mockReturnValue(said)

      await expect(service().check()).rejects.toThrow(NeedsLogin)
    })

    it.each([
      ['a page without the profile', { body: '<html>novo</html>' }],
      ['a profile without identifier', { body: page('"name":"Perfil"') }],
    ])('says Netflix changed on %s', async (_, said) => {
      answer.mockReturnValue(said)

      await expect(service().check()).rejects.toThrow(Changed)
    })

    it.each([
      [429, ServiceRefused],
      [403, ServiceRefused],
      [503, Offline],
    ])('tells %i apart', async (status, error) => {
      answer.mockReturnValue({ status, body: '' })

      await expect(service().check()).rejects.toThrow(error)
    })

    it('tells no internet apart', async () => {
      vi.stubGlobal('fetch', () => Promise.reject(new TypeError('NetworkError')))

      await expect(service().check()).rejects.toThrow(Offline)
    })
  })

  describe('history', () => {
    it('reads page after page until one comes empty', async () => {
      pages = [[movie(1), movie(2)], [movie(3)]]

      const all = await read()

      expect(all.map((one) => one.external_id)).toEqual(['1', '2', '3'])
      expect(all[0]).toEqual({
        kind: 'movie',
        title: 'Filme 1',
        external_id: '1',
        watched_at: '2026-12-22T12:00:00.000Z',
      })
      expect(calls[0]!.init.body).toBe(`param=${encodeURIComponent('{"guid":"GUID-1"}')}`)
    })

    it('stops two days before what was already received', async () => {
      pages = [[movie(1), movie(2), movie(5)], [movie(6)]]

      const all = await read(new Date(NOON - 2 * DAY).toISOString())

      expect(all.map((one) => one.external_id)).toEqual(['1', '2'])
      expect(asked('pathEvaluator')).toBe(1)
    })

    it('stops when a page only repeats', async () => {
      pages = [[movie(1)], [movie(1)], [movie(1)]]

      expect(await read()).toHaveLength(1)
      expect(asked('pathEvaluator')).toBe(2)
    })

    it('asks for each series once, in the language of the profile', async () => {
      pages = [[episode(11), episode(12)], [episode(13)]]
      series = { '900': show(SEASON) }

      const all = await read()

      expect(asked('metadata')).toBe(1)
      expect(calls.find((call) => call.url.pathname.includes('metadata'))!.url.search).toBe(
        '?languages=pt-BR&movieid=900',
      )
      expect(all[0]).toEqual({
        kind: 'episode',
        title: 'Série Inventada',
        external_id: '11',
        external_series_id: '900',
        watched_at: '2026-12-23T12:00:00.000Z',
        episode_name: 'O começo',
        season_name: 'Temporada 2',
        season: 2,
        episode: 1,
        season_size: 3,
        progress: 50,
      })
      // Nos créditos conta como visto; sem posição, a Netflix não diz.
      expect(all[1]!.progress).toBe(100)
      expect(all[2]).not.toHaveProperty('progress')
    })

    it.each([
      ['the series', show(SEASON, { hiddenEpisodeNumbers: true })],
      ['the season', show({ ...SEASON, hiddenEpisodeNumbers: true })],
    ])('sends only names when %s hides the numbers', async (_, body) => {
      pages = [[episode(11)]]
      series = { '900': body }

      const [one] = await read()

      expect(one).toMatchObject({ episode_name: 'O começo' })
      expect(one).not.toHaveProperty('season')
      expect(one).not.toHaveProperty('season_size')
    })

    it.each([
      ['no details', undefined],
      ['details of another shape', '{"video":{"type":"novo"}}'],
    ])('sends the names of the history with %s', async (_, body) => {
      pages = [[episode(11)]]
      series = body ? { '900': body } : {}

      expect((await read())[0]).toEqual({
        kind: 'episode',
        title: 'Série Inventada',
        external_id: '11',
        external_series_id: '900',
        watched_at: '2026-12-23T12:00:00.000Z',
        episode_name: 'Capítulo 11',
      })
    })

    it.each([
      ['a page that is not JSON', '<html>'],
      ['another format', '{"value":{}}'],
      ['no list on the first page', history()],
      ['an item without date', history([{ movieID: 1, title: 'x' }])],
      ['an episode without the name of the series', history([{ movieID: 1, date: 1, title: 'x', series: 2 }])],
    ])('sends nothing doubtful: %s', async (_, body) => {
      answer.mockReturnValue({ body })

      await expect(read()).rejects.toThrow(Changed)
    })

    it('stops at the first refusal', async () => {
      pages = [[episode(11)]]
      const usual = answer.getMockImplementation()!
      answer.mockImplementation((call) =>
        call.url.pathname.includes('metadata') ? { status: 429, body: '' } : usual(call),
      )

      await expect(read()).rejects.toThrow(ServiceRefused)
      expect(calls).toHaveLength(2)
    })

    it('asks for nothing more once cancelled', async () => {
      pages = [[movie(1)], [movie(2)]]
      const controller = new AbortController()
      const got: string[] = []

      await expect(async () => {
        for await (const chunk of service().history(SESSION, { since: null, signal: controller.signal })) {
          got.push(...chunk.map((one) => one.external_id!))
          controller.abort()
        }
      }).rejects.toThrow()

      expect(got).toEqual(['1'])
      expect(calls).toHaveLength(1)
    })
  })

  it('makes one request at a time, a second apart', async () => {
    let clock = 0
    let open = 0
    const starts: number[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      expect(++open).toBe(1)
      starts.push(clock)
      clock += 300
      await Promise.resolve()
      open--
      return { status: 200, url, text: async () => '' }
    })
    const request = netflixRequests({
      now: () => clock,
      wait: async (ms) => {
        clock += ms
      },
    })

    await Promise.all([request('/a'), request('/b'), request('/c')])

    expect(starts).toEqual([0, 1300, 2600])
  })

  it('only reads three addresses of www.netflix.com, with the cookies left to Firefox', async () => {
    pages = [[movie(1), episode(11)]]
    series = { '900': show(SEASON) }

    await service().check()
    await read()

    for (const { url, init } of calls) {
      expect(url.origin).toBe('https://www.netflix.com')
      expect(url.pathname).toMatch(
        /^\/(settings\/viewed\/|api\/aui\/pathEvaluator\/web\/|nq\/website\/memberapi\/release\/metadata$)/,
      )
      expect(init.credentials).toBe('include')
      expect(JSON.stringify(init.headers ?? {}).toLowerCase()).not.toContain('cookie')
    }
  })
})
