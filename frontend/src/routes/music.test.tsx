import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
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
  times: 3,
  heard_at: '2025-11-02T12:00:00-03:00',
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
  heard: 0,
  total: 2,
  score: null,
  scored: 0,
}

const OTHER = 'c0000000-0000-4000-8000-000000000102'

/** `heard` é quantas das duas faixas foram ouvidas. */
const album = (heard = 0) => ({
  ...card,
  colors: null,
  favorite: false,
  heard,
  score: heard ? 8.5 : null,
  scored: heard,
  edition: 'e1',
  editions: [{ id: 'e1', title: 'Cabo Branco', date: '2019-03-01', about: '', tracks: 2 }],
  tracks: [TRACK, OTHER].map((mbid, at) => ({
    mbid,
    title: ['Luz de Serviço', 'Carta Náutica'][at],
    length: 222000,
    disc: 1,
    number: at + 1,
    artists,
    score: at < heard ? 8.5 : null,
    favorite: false,
    status: at < heard ? 'Completed' : null,
    times: at < heard ? 1 : 0,
    heard_at: null,
  })),
  others: [],
})

type Mine = {
  status?: 'Planning' | 'Completed' | null
  favorite?: boolean
  score?: number | null
  video?: string | null
  hearings?: { id: number; heard_at: string | null }[]
  lyrics_shift?: number
}

type Sent = [method: string, path: string, body: unknown]

const trackPage = (mine: object) => ({
  mbid: TRACK,
  title: 'Luz de Serviço',
  length: 222000,
  artists,
  album: card,
  colors: null,
  disc: 1,
  number: 1,
  albums: [],
  status: null,
  score: null,
  favorite: false,
  note: '',
  tags: [],
  hearings: [],
  video: null,
  lyrics_shift: 0,
  ...mine,
})

const LINES = [
  { at: 1000, text: 'uma luz acesa' },
  { at: 5000, text: 'no cais' },
  { at: 9000, text: '' },
]

/** `mine` é o que a pessoa disse da música; sem ele, o provedor está ocupado. */
function server({ music = true, mine, heard = 0, timed = false }: { music?: boolean; mine?: Mine; heard?: number; timed?: boolean } = {}) {
  const sent: Sent[] = []
  let marked = heard
  let said: Mine = { hearings: [], ...mine }
  let own = ''
  const track = (more: object = {}) => [200, { track: trackPage(said), undo: 'token-2', ...more }] as [number, object]
  const calls = mockServer((path, method, url, body) => {
    if (method !== 'GET') sent.push([method, path, body ? JSON.parse(body) : null])
    if (path.endsWith('/me/')) return [200, { ...ME, music }]
    if (path.endsWith('/tags/')) return [200, { results: [] }]
    if (path.endsWith('/music/songs/')) {
      const q = url.searchParams.get('q')
      const found = q === 'xyz' ? [] : [song({ matched: q ? ['title'] : [] })]
      return [200, { results: found, total: found.length, library_total: 1, next_offset: null }]
    }
    if (path.endsWith(`/music/albums/${ALBUM}/`)) return [200, album(marked)]
    if (path.endsWith(`/music/albums/${ALBUM}/hearings/`)) {
      marked = 2
      return [200, { album: album(marked), undo: 'token-1' }]
    }
    if (path.endsWith(`/music/albums/${ALBUM}/wanted/`)) return [200, { album: album(marked), undo: null }]
    if (path.endsWith(`/music/tracks/${TRACK}/`)) {
      if (!mine) return [503, { detail: 'provider_unavailable' }]
      if (method === 'GET') return [200, trackPage(said)]
      if (method === 'DELETE') said = { ...said, status: null, score: null, favorite: false, hearings: [] }
      else said = { ...said, ...JSON.parse(body) }
      return track()
    }
    if (path.endsWith(`/music/tracks/${TRACK}/hearings/`)) {
      const id = said.hearings!.length + 7
      said = { ...said, status: 'Completed', hearings: [{ id, heard_at: '2026-12-27T12:00:00-03:00' }, ...said.hearings!] }
      return track({ hearing: id })
    }
    if (path.includes('/music/hearings/')) {
      const id = Number(path.split('/').at(-2))
      said = {
        ...said,
        hearings:
          method === 'DELETE'
            ? said.hearings!.filter((one) => one.id !== id)
            : said.hearings!.map((one) => (one.id === id ? { id, heard_at: JSON.parse(body).date } : one)),
      }
      return track()
    }
    if (path.endsWith(`/music/tracks/${TRACK}/lyrics/`)) {
      if (method === 'GET') {
        const text = own || 'uma luz acesa\nno cais'
        return [200, { state: 'found', text, source: text, lines: timed && !own ? LINES : [], own: !!own }]
      }
      own = method === 'PUT' ? JSON.parse(body).text : ''
      return [204]
    }
    if (path.endsWith(`/music/tracks/${TRACK}/video/`)) {
      if (method === 'PUT' && !JSON.parse(body).url.includes('youtu')) return [400, { detail: 'not_youtube' }]
      if (method === 'PATCH') return [204]
      said = { ...said, video: method === 'PUT' ? 'abcDEF12345' : null, lyrics_shift: 0 }
      return method === 'PUT' ? [200, { video: said.video }] : [204]
    }
    if (path.endsWith('/music/undo/')) return [204]
    if (path.endsWith('/music/search/')) {
      const kind = url.searchParams.get('kind')
      return [
        200,
        {
          albums: kind === 'albums' ? [{ ...card, heard: 1, score: 8.5, scored: 1 }] : [],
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

  it('says how often and when a song was heard, on its card', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    server()
    await renderApp('/biblioteca')

    expect(await screen.findByText('3×, 2 de nov. de 2025')).toBeInTheDocument()
  })

  it('records a hearing today with one click on the card, once for two quick ones', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { sent } = server({ mine: {} })
    await renderApp('/biblioteca')

    await userEvent.dblClick(await screen.findByRole('button', { name: 'Ouvi de novo: Luz de Serviço' }))

    expect(await screen.findByText('Luz de Serviço: ouvida hoje.')).toBeInTheDocument()
    expect(sent).toEqual([['POST', `/api/shelfaware/v1/music/tracks/${TRACK}/hearings/`, {}]])
  })

  it('moves the hearing just recorded to no date, from the notice', async () => {
    const { sent } = server({ mine: {} })
    await renderApp(`/musica/faixa/${TRACK}`)

    await userEvent.click(await screen.findByRole('button', { name: 'Ouvi hoje' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Mudar data' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

    const dates = await screen.findByRole('region', { name: 'Quando ouvi' })
    expect(await within(dates).findByText('Sem data')).toBeInTheDocument()
    expect(sent.at(-1)).toEqual(['PATCH', '/api/shelfaware/v1/music/hearings/7/', { date: null }])
    expect(screen.getByRole('button', { name: 'Ouvi de novo' })).toBeInTheDocument()
  })

  it('takes one date off, with undo', async () => {
    const { sent } = server({ mine: { status: 'Completed', hearings: [{ id: 4, heard_at: '2025-11-02T12:00:00-03:00' }] } })
    await renderApp(`/musica/faixa/${TRACK}`)

    await userEvent.click(await screen.findByRole('button', { name: 'Apagar a data 2 de nov. de 2025' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))

    await waitFor(() =>
      expect(sent).toEqual([
        ['DELETE', '/api/shelfaware/v1/music/hearings/4/', null],
        ['POST', '/api/shelfaware/v1/music/undo/', { token: 'token-2' }],
      ]),
    )
  })

  it('changes the status from the panel of a song, keeping the list still', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { calls, sent } = server({ mine: { status: 'Completed' } })
    await renderApp('/biblioteca')
    await userEvent.click(await screen.findByRole('button', { name: 'Mais ações: Luz de Serviço' }))
    const panel = await screen.findByRole('dialog', { name: 'Luz de Serviço' })
    const lists = () => calls.filter((call) => call.includes('/music/songs/')).length
    const before = lists()

    await userEvent.click(await within(panel).findByRole('button', { name: 'Quero ouvir' }))

    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Quero ouvir' })).toHaveAttribute('aria-pressed', 'true'))
    expect(sent).toEqual([['PATCH', `/api/shelfaware/v1/music/tracks/${TRACK}/`, { status: 'Planning' }]])
    expect(lists()).toBe(before)

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(lists()).toBe(before + 1))
  })

  it('takes a song out of the library from its panel, with undo', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { sent } = server({ mine: { status: 'Completed', favorite: true } })
    await renderApp('/biblioteca')
    await userEvent.click(await screen.findByRole('button', { name: 'Mais ações: Luz de Serviço' }))
    const panel = await screen.findByRole('dialog')

    await userEvent.click(await within(panel).findByRole('button', { name: 'Tirar da biblioteca' }))

    expect(await screen.findByText('Luz de Serviço saiu da biblioteca.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument()
    expect(sent).toEqual([['DELETE', `/api/shelfaware/v1/music/tracks/${TRACK}/`, null]])
    expect(within(panel).queryByRole('button', { name: 'Tirar da biblioteca' })).not.toBeInTheDocument()
  })

  it('asks the server only for the statuses a song has', async () => {
    localStorage.setItem('shelfaware.media', 'music')
    const { calls } = server()
    await renderApp('/biblioteca?status=["Paused","Completed"]')

    expect(await screen.findByRole('button', { name: 'Ouvidas' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls.filter((call) => call.includes('/music/songs/'))).toEqual([
      'GET /api/shelfaware/v1/music/songs/?status=Completed&offset=0&limit=40',
    ])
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

  it('marks a whole album with one date and takes it back at once', async () => {
    const { sent } = server()
    await renderApp(`/musica/album/${ALBUM}`)
    expect(await screen.findByText('0 de 2 músicas ouvidas')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ouvi o álbum' }))
    // Nenhuma ouvida: não há o que escolher.
    expect(screen.queryByRole('group', { name: 'Quais músicas?' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Sem data' }))

    expect(await screen.findByText('2 de 2 músicas ouvidas')).toBeInTheDocument()
    expect(screen.getByText('média de 2 notas suas')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() =>
      expect(sent).toEqual([
        ['POST', `/api/shelfaware/v1/music/albums/${ALBUM}/hearings/`, { date: null, missing: false }],
        ['POST', '/api/shelfaware/v1/music/undo/', { token: 'token-1' }],
      ]),
    )
    expect(screen.getByRole('link', { name: 'Luz de Serviço' })).toHaveAttribute('href', `/app/musica/faixa/${TRACK}`)
  })

  it('marks only the songs of an album that were missing', async () => {
    const { sent } = server({ heard: 1 })
    await renderApp(`/musica/album/${ALBUM}`)

    await userEvent.click(await screen.findByRole('button', { name: 'Ouvi o álbum' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Só a que falta' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sem data' }))

    await waitFor(() => expect(sent[0]?.[2]).toEqual({ date: null, missing: true }))
  })

  it('says when no song of the album was left to want', async () => {
    server({ heard: 2 })
    await renderApp(`/musica/album/${ALBUM}`)

    await userEvent.click(await screen.findByRole('button', { name: 'Quero ouvir todas' }))

    expect(await screen.findByText('Todas as músicas de Cabo Branco já estavam na biblioteca.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
  })

  it('has nowhere to score the album, only its songs', async () => {
    const { sent } = server({ heard: 1, mine: {} })
    await renderApp(`/musica/album/${ALBUM}`)
    await screen.findByText('média de 1 nota sua')

    expect(screen.getAllByRole('button', { name: /^Nota/ }).map((one) => one.getAttribute('aria-label'))).toEqual([
      'Nota de Luz de Serviço',
      'Nota de Carta Náutica',
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Ouvi de novo: Luz de Serviço' }))

    await waitFor(() => expect(sent).toEqual([['POST', `/api/shelfaware/v1/music/tracks/${TRACK}/hearings/`, {}]]))
    expect(screen.getByRole('button', { name: 'Ouvi Carta Náutica' })).toBeInTheDocument()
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
    expect(await within(albums).findByText('1 de 2 ouvidas')).toBeInTheDocument()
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

  it('shows the lyrics, keeps a version of the user and brings the original back', async () => {
    const { sent } = server({ mine: {} })
    await renderApp(`/musica/faixa/${TRACK}`)
    const lyrics = await screen.findByRole('region', { name: 'Letra' })
    expect(await within(lyrics).findByText(/uma luz acesa/)).toBeInTheDocument()
    expect(within(lyrics).getByText('Letra do LRCLIB.')).toBeInTheDocument()

    await userEvent.click(within(lyrics).getByRole('button', { name: 'Editar letra' }))
    await userEvent.clear(within(lyrics).getByRole('textbox'))
    await userEvent.type(within(lyrics).getByRole('textbox'), 'a minha')
    await userEvent.click(within(lyrics).getByRole('button', { name: 'Guardar' }))

    expect(await within(lyrics).findByText('Sua versão. Só você vê.')).toBeInTheDocument()

    await userEvent.click(within(lyrics).getByRole('button', { name: 'Editar letra' }))
    await userEvent.click(within(lyrics).getByRole('button', { name: 'Voltar à original' }))

    expect(await within(lyrics).findByText('Letra do LRCLIB.')).toBeInTheDocument()
    expect(sent).toEqual([
      ['PUT', `/api/shelfaware/v1/music/tracks/${TRACK}/lyrics/`, { text: 'a minha' }],
      ['DELETE', `/api/shelfaware/v1/music/tracks/${TRACK}/lyrics/`, null],
    ])
  })

  it('links a video, and asks YouTube nothing before it is played', async () => {
    server({ mine: {} })
    await renderApp(`/musica/faixa/${TRACK}`)
    const address = await screen.findByRole('textbox', { name: 'Endereço do vídeo no YouTube' })

    await userEvent.type(address, 'https://vimeo.com/1')
    await userEvent.click(screen.getByRole('button', { name: 'Ligar vídeo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Esse endereço não é do YouTube.')

    await userEvent.clear(address)
    await userEvent.type(address, 'https://youtu.be/abcDEF12345')
    await userEvent.click(screen.getByRole('button', { name: 'Ligar vídeo' }))

    const play = await screen.findByRole('button', { name: 'Tocar o vídeo' })
    expect(document.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('link', { name: 'Abrir no YouTube' })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=abcDEF12345',
    )
    await userEvent.click(play)
    expect(screen.getByTitle('Vídeo de Luz de Serviço')).toHaveAttribute(
      'src',
      `https://www.youtube-nocookie.com/embed/abcDEF12345?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`,
    )
  })

  it('takes the video off, with undo', async () => {
    const { sent } = server({ mine: { video: 'abcDEF12345' } })
    await renderApp(`/musica/faixa/${TRACK}`)

    await userEvent.click(await screen.findByRole('button', { name: 'Trocar ou tirar o vídeo' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tirar o vídeo' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))

    expect(await screen.findByRole('button', { name: 'Tocar o vídeo' })).toBeInTheDocument()
    expect(sent).toEqual([
      ['DELETE', `/api/shelfaware/v1/music/tracks/${TRACK}/video/`, null],
      ['PUT', `/api/shelfaware/v1/music/tracks/${TRACK}/video/`, { url: 'https://www.youtube.com/watch?v=abcDEF12345' }],
    ])
  })

  /** Um vídeo de mentira: guarda o que lhe pedem e diz em que segundo está. */
  async function play(shift = 0) {
    const { sent } = server({ mine: { video: 'abcDEF12345', lyrics_shift: shift }, timed: true })
    await renderApp(`/musica/faixa/${TRACK}`)
    const lines = await screen.findByRole('group', { name: 'Linhas da letra' })
    await userEvent.click(await screen.findByRole('button', { name: 'Tocar o vídeo' }))
    const frame = screen.getByTitle<HTMLIFrameElement>('Vídeo de Luz de Serviço').contentWindow!
    const asked: unknown[] = []
    vi.spyOn(frame, 'postMessage').mockImplementation((message: unknown) => void asked.push(JSON.parse(message as string)))
    const say = (what: object, origin = 'https://www.youtube-nocookie.com') =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(what), origin, source: frame }))
      })
    const at = (seconds: number, origin?: string) => say({ event: 'infoDelivery', info: { currentTime: seconds } }, origin)
    const current = () => lines.querySelector('[aria-current]')?.textContent
    return { sent, lines, asked, say, at, current }
  }

  it('follows the video, line by line', async () => {
    const { asked, at, current } = await play()
    await waitFor(() => expect(asked).toContainEqual({ event: 'listening', id: 1, channel: 'widget' }))

    at(0.5)
    expect(current()).toBeUndefined()
    at(1.2)
    expect(current()).toBe('uma luz acesa')
    at(5)
    expect(current()).toBe('no cais')
    // Outra página não manda na letra.
    at(1.2, 'https://outra.example')
    expect(current()).toBe('no cais')
  })

  it('takes the video to the line pressed, counting the adjustment', async () => {
    const { lines, asked, at, current } = await play(500)
    at(1.2)
    expect(current()).toBeUndefined()

    await userEvent.click(within(lines).getByRole('button', { name: 'no cais' }))

    expect(asked).toContainEqual({ event: 'command', func: 'seekTo', args: [5.5, true], id: 1, channel: 'widget' })
    expect(current()).toBe('no cais')
  })

  it('stops following when scrolled, until asked back', async () => {
    const { lines, at } = await play()
    const scroll = vi.fn()
    lines.scrollTo = scroll as typeof lines.scrollTo
    at(1.2)
    expect(scroll).toHaveBeenCalledTimes(1)

    fireEvent.wheel(lines)
    at(5)
    expect(scroll).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Voltar à linha atual' }))

    expect(scroll).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Voltar à linha atual' })).not.toBeInTheDocument()
  })

  it('keeps the adjustment of the lyrics, half a second at a time', async () => {
    const { sent } = await play()

    await userEvent.click(screen.getByRole('button', { name: 'Atrasar a letra meio segundo' }))
    await userEvent.click(screen.getByRole('button', { name: 'Atrasar a letra meio segundo' }))

    expect(await screen.findByText('+1,0 s')).toBeInTheDocument()
    await waitFor(() =>
      expect(sent).toEqual([
        ['PATCH', `/api/shelfaware/v1/music/tracks/${TRACK}/video/`, { shift: 500 }],
        ['PATCH', `/api/shelfaware/v1/music/tracks/${TRACK}/video/`, { shift: 1000 }],
      ]),
    )
  })

  it('leaves the lyrics to be read when the video refuses to play here', async () => {
    const { lines, say, at } = await play()

    at(0)
    say({ event: 'onError', info: 150 })

    expect(within(lines).getByText('no cais')).toBeInTheDocument()
    expect(within(lines).queryByRole('button')).not.toBeInTheDocument()
    const why = screen.getByRole('alert')
    expect(why).toHaveTextContent('Este vídeo não toca aqui')
    await userEvent.click(within(why).getByRole('button', { name: 'Trocar o vídeo' }))
    expect(screen.getByRole('textbox', { name: 'Endereço do vídeo no YouTube' })).toBeInTheDocument()
  })

  it('leaves the lyrics to be read when the player says nothing', async () => {
    const { lines, current } = await play()

    expect(within(lines).getByText('no cais')).toBeInTheDocument()
    expect(within(lines).queryByRole('button')).not.toBeInTheDocument()
    expect(current()).toBeUndefined()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
