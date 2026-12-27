import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BUSY } from '../app/music'
import { ME, mockServer, renderApp } from '../test-app'

const ALBUM = 'b0000000-0000-4000-8000-000000000001'
const ARTIST = 'a0000000-0000-4000-8000-000000000001'
const TRACK = 'c0000000-0000-4000-8000-000000000101'

const artists = [{ mbid: ARTIST, name: 'Os Sinaleiros', joined: '' }]

const song = (over: object = {}) => ({
  mbid: TRACK,
  title: 'Luz de Serviço',
  artists,
  album: { mbid: ALBUM, title: 'Cabo Branco' },
  image: null,
  score: 8,
  favorite: false,
  status: 'Completed',
  matched: [],
  ...over,
})

const card = {
  mbid: ALBUM,
  title: 'Cabo Branco',
  kind: 'album',
  released: '2019-03-01',
  image: null,
  artists,
  status: null,
  score: null,
}

const album = (entry: object | null = null) => ({
  mbid: ALBUM,
  title: 'Cabo Branco',
  kind: 'album',
  released: '2019-03-01',
  image: null,
  colors: null,
  artists,
  entry,
  edition: 'e1',
  editions: [{ id: 'e1', title: 'Cabo Branco', date: '2019-03-01', about: '', tracks: 1 }],
  tracks: [
    {
      mbid: TRACK,
      title: 'Luz de Serviço',
      length: 222000,
      disc: 1,
      number: 1,
      artists,
      score: null,
      favorite: false,
      kept: false,
    },
  ],
  track_average: null,
  others: [],
})

const planned = {
  status: 'Planning',
  score: null,
  note: '',
  favorite: false,
  edition: 'e1',
  tags: [],
  added_at: '2026-12-01T12:00:00Z',
  hearings: [],
}

type Sent = [method: string, path: string, body: unknown]

const trackPage = (mine: object) => ({
  mbid: TRACK,
  title: 'Luz de Serviço',
  length: 222000,
  artists,
  album: { ...card, status: null },
  colors: null,
  disc: 1,
  number: 1,
  albums: [],
  score: null,
  favorite: false,
  kept: false,
  in_library: true,
  ...mine,
})

/** `mine` é a música guardada sozinha, sem o álbum; sem ele, o provedor está ocupado. */
function server({ music = true, mine }: { music?: boolean; mine?: { favorite?: boolean; kept?: boolean } } = {}) {
  const sent: Sent[] = []
  let entry: object | null = null
  let said = { ...mine }
  const calls = mockServer((path, method, url, body) => {
    if (method !== 'GET') sent.push([method, path, body ? JSON.parse(body) : null])
    if (path.endsWith('/me/')) return [200, { ...ME, music }]
    if (path.endsWith('/tags/')) return [200, { results: [] }]
    if (path.endsWith('/music/songs/')) {
      const q = url.searchParams.get('q')
      const alone = mine ? { status: null, score: null, favorite: !!said.favorite } : {}
      const found = q === 'xyz' ? [] : [song({ matched: q ? ['title'] : [], ...alone })]
      return [200, { results: found, total: found.length, library_total: 1, next_offset: null, statuses: ['Completed'] }]
    }
    if (path.endsWith(`/music/albums/${ALBUM}/`)) {
      if (method === 'POST') entry = { ...planned, ...JSON.parse(body) }
      return method === 'GET' ? [200, album(entry)] : [201, { album: album(entry), undo: 'token-1' }]
    }
    if (path.endsWith(`/music/tracks/${TRACK}/`)) {
      if (!mine) return [503, { detail: 'provider_unavailable' }]
      if (method === 'GET') return [200, trackPage(said)]
      said = { ...said, ...JSON.parse(body) }
      return [200, { track: trackPage(said), undo: 'token-2' }]
    }
    if (path.endsWith('/music/undo/')) return [204]
    if (path.endsWith('/music/search/')) {
      const kind = url.searchParams.get('kind')
      return [
        200,
        {
          albums: kind === 'albums' ? [{ ...card, status: 'Completed' }] : [],
          artists: kind === 'artists' ? [{ ...artists[0], kind: 'Group', about: '', country: 'BR', in_library: false }] : [],
          tracks: [],
        },
      ]
    }
    if (path.endsWith('/library/')) {
      return [
        200,
        {
          results: [],
          songs: url.searchParams.get('songs') ? [{ ...song(), at: 0 }] : [],
          total: 1,
          library_total: 1,
          next_offset: null,
          media_types: [],
        },
      ]
    }
    return [404, {}]
  })
  return { calls, sent }
}

beforeEach(() => {
  localStorage.clear()
  BUSY.retries = 0
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1152)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('music', () => {
  it('lists songs when music is chosen, and searches them', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { calls } = server()
    await renderApp('/biblioteca')

    expect(await screen.findByRole('link', { name: 'Abrir Luz de Serviço' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Os Sinaleiros' })).toHaveAttribute('href', `/app/musica/artista/${ARTIST}`)
    expect(screen.getByRole('link', { name: 'Cabo Branco' })).toHaveAttribute('href', `/app/musica/album/${ALBUM}`)
    expect(screen.getByText('1 música')).toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox'), 'xyz')
    expect(await screen.findByText('Nenhuma música na biblioteca com essa busca.')).toBeInTheDocument()
    expect(calls).toContain('GET /api/shelfaware/v1/music/songs/?q=xyz&offset=0&limit=40')
  })

  it('hearts a song from its card', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { sent } = server()
    await renderApp('/biblioteca')

    await userEvent.click(await screen.findByRole('button', { name: 'Favorito: Luz de Serviço' }))

    await waitFor(() =>
      expect(sent).toContainEqual(['PATCH', `/api/shelfaware/v1/music/tracks/${TRACK}/`, { favorite: true }]),
    )
  })

  it('scores a song from the bar over its cover', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { sent } = server()
    await renderApp('/biblioteca')

    await userEvent.click(await screen.findByRole('button', { name: 'Nota: Luz de Serviço' }))
    await userEvent.keyboard('{End}{Enter}')

    await waitFor(() =>
      expect(sent).toContainEqual(['PATCH', `/api/shelfaware/v1/music/tracks/${TRACK}/`, { score: 10 }]),
    )
  })

  it('records a date on the album from the panel of a song, keeping the list still', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { calls, sent } = server({ mine: { kept: true } })
    await renderApp('/biblioteca')
    await userEvent.click(await screen.findByRole('button', { name: 'Mais ações: Luz de Serviço' }))
    const panel = await screen.findByRole('dialog', { name: 'Luz de Serviço' })
    const lists = () => calls.filter((call) => call.includes('/music/songs/')).length
    const before = lists()

    await userEvent.click(await within(panel).findByRole('button', { name: 'Já ouvi' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

    expect(await within(panel).findByRole('button', { name: /Status: Ouvido/ })).toBeInTheDocument()
    expect(sent).toContainEqual(['POST', `/api/shelfaware/v1/music/albums/${ALBUM}/`, { status: 'Completed', date: null }])
    expect(lists()).toBe(before)

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(lists()).toBe(before + 1))
  })

  it('takes a song kept on its own out of the library from its panel', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { sent } = server({ mine: { kept: true, favorite: true } })
    await renderApp('/biblioteca')
    await userEvent.click(await screen.findByRole('button', { name: 'Mais ações: Luz de Serviço' }))
    const panel = await screen.findByRole('dialog')

    await userEvent.click(await within(panel).findByRole('button', { name: 'Tirar a música da biblioteca' }))

    await waitFor(() =>
      expect(sent).toContainEqual([
        'PATCH',
        `/api/shelfaware/v1/music/tracks/${TRACK}/`,
        { favorite: false, kept: false, score: null },
      ]),
    )
  })

  it('brings songs first, then albums, then artists from the catalogue', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    server()
    await renderApp('/biblioteca?q=cabo&online=true')

    await screen.findByRole('region', { name: 'Artistas' })

    expect(screen.getAllByRole('region').map((one) => one.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining(['Músicas', 'Álbuns', 'Artistas']),
    )
    const names = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)
    expect(names).toEqual(['Músicas', 'Álbuns', 'Artistas'])
  })

  it('shows hearted songs among the other titles', async () => {
    server()
    await renderApp('/biblioteca')

    expect(await screen.findByRole('link', { name: 'Abrir Luz de Serviço' })).toBeInTheDocument()
    expect(screen.getByText('Música')).toBeInTheDocument()
  })

  it('adds an album and takes the addition back', async () => {
    const { sent } = server()
    await renderApp(`/musica/album/${ALBUM}`)

    await userEvent.click(await screen.findByRole('button', { name: 'Quero ouvir' }))

    expect(await screen.findByRole('button', { name: /Status: Quero ouvir/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() =>
      expect(sent).toEqual([
        ['POST', `/api/shelfaware/v1/music/albums/${ALBUM}/`, { status: 'Planning' }],
        ['POST', '/api/shelfaware/v1/music/undo/', { token: 'token-1' }],
      ]),
    )
    expect(screen.getByRole('link', { name: 'Luz de Serviço' })).toHaveAttribute('href', `/app/musica/faixa/${TRACK}`)
  })

  it('says MusicBrainz did not answer, with another try', async () => {
    const { calls } = server()
    await renderApp(`/musica/faixa/${TRACK}`)

    expect(await screen.findByRole('alert')).toHaveTextContent('O MusicBrainz não respondeu.')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    await waitFor(() => expect(calls.filter((call) => call.includes('/music/tracks/'))).toHaveLength(2))
  })

  it('asks again by itself while MusicBrainz is busy', async () => {
    BUSY.retries = 1
    BUSY.delay = 10
    const { calls } = server()
    await renderApp(`/musica/faixa/${TRACK}`)

    expect(await screen.findByRole('alert')).toHaveTextContent('O MusicBrainz não respondeu.')
    expect(calls.filter((call) => call.includes('/music/tracks/'))).toHaveLength(2)
  })

  it('searches the catalogue in groups, marking what is there', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    server()
    await renderApp('/biblioteca?online=true&q=cabo')

    const albums = await screen.findByRole('region', { name: 'Álbuns' })
    expect(await within(albums).findByText('Ouvido')).toBeInTheDocument()
    const found = screen.getByRole('region', { name: 'Artistas' })
    expect(await within(found).findByRole('link', { name: /Os Sinaleiros/ })).toBeInTheDocument()
    expect(await screen.findByText('Nada encontrado para "cabo".')).toBeInTheDocument()
  })

  it('leaves the menu when switched off', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    server({ music: false })
    await renderApp('/biblioteca')

    await userEvent.click(await screen.findByRole('button', { name: /Mídia/ }))

    expect(screen.queryByRole('menuitemradio', { name: 'Músicas' })).not.toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Todas as mídias' })).toBeChecked()
  })
})
