// O Crunchyroll, com respostas inventadas no formato das de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Viewing } from '../src/api'
import { crunchyroll, crunchyrollRequests } from '../src/services/crunchyroll'
import { digest } from '../src/services/digest'
import { Changed, NeedsLogin, Offline, OtherProfile, ServiceRefused, type Session } from '../src/services/types'
import { deviceId, clear } from '../src/store'
import { fakeFirefox } from './firefox'

const DAY = 24 * 60 * 60 * 1000
const NOON = Date.parse('2026-12-23T12:00:00Z')
const DEVICE = '00000000-0000-4000-8000-000000000000'

const session = async (): Promise<Session> => ({
  profile: await digest('PERFIL-1'),
  name: 'Perfil Um',
  language: 'en-US',
  guid: 'PERFIL-1',
})

type Meta = Record<string, unknown>
const episode = (number: number, date = NOON - number * DAY, meta: Meta = {}, more: object = {}) => ({
  id: `E${number}`,
  date_played: new Date(date).toISOString(),
  fully_watched: true,
  playhead: 1400,
  panel: {
    type: 'episode',
    title: `Nome ${number}`,
    episode_metadata: {
      series_id: 'S1',
      series_title: 'Série Inventada (English Dub)',
      season_title: 'Série Inventada Season 2',
      season_slug_title: 'season-2',
      series_slug_title: 'serie-inventada',
      season_number: 2,
      episode_number: number + 12,
      episode_air_date: '2025-04-06T00:00:00Z',
      duration_ms: 1_400_000,
      ...meta,
    },
  },
  ...more,
})

type Call = { url: URL; init: RequestInit }
type Said = { status?: number; body: unknown }

describe('Crunchyroll', () => {
  let calls: Call[]
  let pages: object[][]
  let token: object
  let issued: number
  let clock: number
  const answer = vi.fn<(call: Call) => Said>()

  const usual = ({ url }: Call): Said => {
    if (url.pathname === '/auth/v1/token') {
      issued++
      return { body: { ...token, access_token: `PASSE-${issued}` } }
    }
    if (url.pathname === '/accounts/v1/me/profile') {
      return { body: { profile_name: 'Perfil Um', username: 'fulano', email: 'fulano@example.com' } }
    }
    const number = Number(url.searchParams.get('page'))
    const more = number < pages.length
    return { body: { data: pages[number - 1] ?? [], meta: more ? { next_page: '/mais' } : {}, total: 100 } }
  }

  beforeEach(() => {
    fakeFirefox()
    calls = []
    pages = []
    issued = 0
    clock = NOON
    token = { account_id: 'CONTA', profile_id: 'PERFIL-1', expires_in: 300, refresh_token: 'RENOVAR' }
    answer.mockReset().mockImplementation(usual)
    vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
      const call = { url: new URL(address), init }
      calls.push(call)
      const { status = 200, body } = answer(call)
      return { status, url: address, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const service = () =>
    crunchyroll(crunchyrollRequests({ wait: async () => undefined }), { device: async () => DEVICE, now: () => clock })

  async function read(since: string | null = null, from = service()) {
    const all: Viewing[] = []
    for await (const chunk of from.history(await session(), { since, signal: new AbortController().signal })) {
      all.push(...chunk)
    }
    return all
  }
  const asked = (part: string) => calls.filter((call) => call.url.pathname.includes(part)).length
  const header = (call: Call) => (call.init.headers as Record<string, string>).Authorization

  describe('the pass and the profile', () => {
    it('asks for the pass with its own device, and gives the profile as a digest', async () => {
      const found = await service().check()

      expect(found).toEqual({ ...(await session()), name: 'Perfil Um' })
      const [pass, profile] = calls
      expect(pass!.url.href).toBe('https://www.crunchyroll.com/auth/v1/token')
      expect(pass!.init.method).toBe('POST')
      expect(Object.fromEntries(new URLSearchParams(pass!.init.body as string))).toEqual({
        device_id: DEVICE,
        device_type: 'Shelfaware',
        grant_type: 'etp_rt_cookie',
      })
      expect(header(profile!)).toBe('Bearer PASSE-1')
    })

    it('never uses the e-mail as a name', async () => {
      answer.mockImplementation((call) =>
        call.url.pathname.endsWith('/profile') ? { body: { username: 'fulano@example.com' } } : usual(call),
      )

      expect((await service().check()).name).toBe('Crunchyroll')
    })

    it('uses the account when the answer has no profile', async () => {
      token = { account_id: 'CONTA', expires_in: 300 }

      expect((await service().check()).guid).toBe('CONTA')
    })

    it.each([
      ['refused as unknown', { status: 401, body: {} }, NeedsLogin],
      ['without a session', { status: 400, body: { error: 'invalid_grant' } }, NeedsLogin],
      ['another client', { status: 400, body: { error: 'invalid_client' } }, Changed],
      ['another format', { body: { novo: true } }, Changed],
      ['an account that is not an identifier', { body: { access_token: 'x', account_id: '../x' } }, Changed],
      ['too many requests', { status: 429, body: {} }, ServiceRefused],
      ['a barrier of Cloudflare', { status: 503, body: '<html><title>Just a moment...</title></html>' }, ServiceRefused],
      ['out of service', { status: 503, body: {} }, Offline],
    ])('says what a pass %s means, and asks nothing else', async (_, said, error) => {
      answer.mockReturnValue(said)

      await expect(service().check()).rejects.toThrow(error)
      expect(calls).toHaveLength(1)
    })
  })

  describe('history', () => {
    it('turns an episode into what the server takes', async () => {
      pages = [[episode(1)]]

      expect(await read()).toEqual([
        {
          kind: 'episode',
          title: 'Série Inventada',
          external_series_id: 'S1',
          external_id: 'E1',
          episode_name: 'Nome 1',
          season_name: 'Série Inventada Season 2',
          season: 2,
          episode: 13,
          air_date: '2025-04-06',
          watched_at: new Date(NOON - DAY).toISOString(),
          progress: 100,
        },
      ])
    })

    it('says how far an episode left halfway went', async () => {
      pages = [
        [
          episode(1, NOON, {}, { fully_watched: false, playhead: 700 }),
          episode(2, NOON, {}, { fully_watched: false, playhead: 0 }),
          episode(3, NOON, { duration_ms: undefined }, { fully_watched: false }),
        ],
      ]

      expect((await read()).map((one) => one.progress)).toEqual([50, 0, 0])
    })

    it.each([
      ['without a number', { episode_number: null }],
      ['in a season of movies', { season_slug_title: 'the-movie' }],
    ])('leaves to the server what an item %s is', async (_, meta) => {
      pages = [[episode(1, NOON, meta)]]

      expect(await read()).toEqual([
        {
          kind: 'unknown',
          title: 'Nome 1',
          episode_name: 'Nome 1',
          external_id: 'E1',
          watched_at: new Date(NOON).toISOString(),
          progress: 100,
        },
      ])
    })

    it('leaves out a day that means nothing', async () => {
      pages = [[episode(1, NOON, { episode_air_date: '0001-01-01T00:00:00Z' })]]

      expect((await read())[0]).not.toHaveProperty('air_date')
    })

    it('skips music and what left the catalogue, and goes on', async () => {
      const gone = { ...episode(2), panel: undefined }
      const music = { ...episode(3), panel: { type: 'musicvideo', title: 'Canção' } }
      pages = [[gone, music], [episode(1)]]

      expect((await read()).map((one) => one.external_id)).toEqual(['E1'])
      expect(asked('watch-history')).toBe(2)
    })

    it.each([
      ['not the expected list', { items: [] }],
      ['an item without date', { data: [{ id: 'E1' }] }],
      ['videos that can no longer be read', { data: [{ ...episode(1), panel: { type: 'episode', title: 'x' } }] }],
    ])('says Crunchyroll changed on %s', async (_, body) => {
      answer.mockImplementation((call) => (call.url.pathname.includes('watch-history') ? { body } : usual(call)))

      await expect(read()).rejects.toThrow(Changed)
    })

    it('reads page after page while there is another', async () => {
      pages = [[episode(1)], [episode(2)]]

      expect(await read()).toHaveLength(2)
      expect(calls.at(-1)!.url.search).toBe('?page=2&page_size=100&locale=en-US')
      expect(calls.at(-1)!.url.pathname).toBe('/content/v2/CONTA/watch-history')
    })

    it('stops two days before the last one received', async () => {
      pages = [[episode(1), episode(5)], [episode(9)]]

      const all = await read(new Date(NOON - DAY).toISOString())

      expect(all.map((one) => one.external_id)).toEqual(['E1'])
      expect(asked('watch-history')).toBe(1)
    })

    it('asks for another pass when the first is about to end', async () => {
      pages = [[episode(1)], [episode(2)]]
      const from = service()
      await from.check()
      answer.mockImplementation((call) => {
        const said = usual(call)
        if (call.url.pathname.includes('watch-history')) clock += 5 * 60 * 1000
        return said
      })

      await read(null, from)

      expect(asked('/token')).toBe(2)
      expect(calls.filter((call) => call.url.pathname.includes('watch-history')).map(header)).toEqual([
        'Bearer PASSE-1',
        'Bearer PASSE-2',
      ])
    })

    it('asks for one more pass when one is refused, and then for the login', async () => {
      pages = [[episode(1)]]
      answer.mockImplementation((call) =>
        call.url.pathname.includes('watch-history') ? { status: 401, body: {} } : usual(call),
      )

      await expect(read()).rejects.toThrow(NeedsLogin)
      expect(asked('/token')).toBe(2)
    })

    it('reads nothing when a new pass is of another profile', async () => {
      pages = [[episode(1)]]
      token = { account_id: 'CONTA', profile_id: 'PERFIL-2', expires_in: 300 }

      await expect(read()).rejects.toThrow(OtherProfile)
      expect(asked('watch-history')).toBe(0)
    })

    it('forgets the pass when the reading ends', async () => {
      pages = [[episode(1)]]
      const from = service()
      await from.check()

      await read(null, from)
      await read(null, from)

      expect(asked('/token')).toBe(2)
    })

    it('sends the pass and asks only Crunchyroll, and keeps nothing of it', async () => {
      const firefox = fakeFirefox()
      pages = [[episode(1)]]
      const from = service()
      await from.check()

      const all = await read(null, from)

      expect(calls.every((call) => call.url.origin === 'https://www.crunchyroll.com')).toBe(true)
      expect(calls.filter((call) => call.init.method === 'POST').map((call) => call.url.pathname)).toEqual([
        '/auth/v1/token',
      ])
      const kept = JSON.stringify([
        await firefox.browser.storage.local.get(),
        await firefox.browser.storage.session.get(),
        all,
      ])
      expect(kept).not.toMatch(/PASSE|RENOVAR|CONTA|example\.com/)
    })
  })

  describe('the device', () => {
    it('is one for this installation, until disconnecting', async () => {
      const first = await deviceId()

      expect(await deviceId()).toBe(first)
      expect(first).toMatch(/^[0-9a-f-]{36}$/)

      await clear()

      expect(await deviceId()).not.toBe(first)
    })
  })
})
