import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createQueryClient } from '../app/session'
import { useExtension } from '../app/extension'
import { Connections } from '../components/sync/Connections'
import i18n from '../i18n'
import { ME, mockServer, renderApp } from '../test-app'

// Todos os nomes são inventados.
const counts = (more: object = {}) => ({
  total: 0,
  ready: 0,
  recorded: 0,
  present: 0,
  rewatch: 0,
  dated: 0,
  review: 0,
  unfinished: 0,
  ignored: 0,
  disabled: 0,
  series: 0,
  wanted: 0,
  movies: 0,
  recorded_movies: 0,
  ...more,
})

const batch = (more: object = {}) => ({
  id: 3,
  service: 'netflix',
  origin: 'file',
  stage: 'preview',
  error: '',
  created_at: '2026-12-20T12:00:00-03:00',
  confirmed: false,
  approval: '',
  restorable: false,
  repeated: 0,
  invalid: 0,
  counts: counts({ total: 4, ready: 3, movies: 1, present: 1 }),
  progress: { done: 4, total: 4 },
  ...more,
})

const title = (more: object = {}) => ({
  id: 8,
  name: 'Escuro',
  named_kind: 'series',
  match: 'matched',
  media_type: 'tv',
  media_id: '10',
  matched_title: 'Escuro',
  matched_year: 2017,
  image: null,
  ...more,
})

const row = (more: object = {}) =>
  title({ ...counts({ ready: 2 }), status_change: null, days: [], ...more })

const candidate = (media_id: string, year: number) => ({
  media_type: 'movie',
  media_id,
  title: 'Retorno',
  original_title: 'Return',
  year,
  image: null,
})

const viewing = (id: number, more: object = {}) => ({
  id,
  day: '2025-03-04',
  season_name: '',
  episode_name: '',
  season: null,
  episode: null,
  ...more,
})

const NOTHING = { titles: [], episodes: [], ignored: [] }

const episode = (number: number, more: object = {}) => ({
  source: 'tmdb',
  media_id: '10',
  season: 1,
  number,
  show: 'Escuro',
  name: `Capítulo ${number}`,
  image: null,
  air_date: null,
  ...more,
})

const season = (number: number) => ({
  source: 'tmdb',
  media_id: '10',
  title: 'Escuro',
  seasons: [
    { number: 1, name: '' },
    { number: 2, name: '' },
  ],
  season: number,
  episodes: [1, 2, 3].map((one) => episode(one, { season: number })),
  related: [],
})

const toPick = (id: number, more: object = {}) => ({
  ...viewing(id, { episode_name: `Nome ${id}` }),
  state: 'review',
  opens_season: null,
  current: null,
  suggestion: null,
  reason: '',
  ...more,
})

type Setup = {
  picking?: object[]
  batches?: object[]
  titles?: object[]
  review?: object
  upload?: [number, object][]
  links?: object[]
}

function server({ batches = [], titles = [], review = NOTHING, upload = [], links = [], picking = [] }: Setup = {}) {
  const sent: [string, string, unknown][] = []
  const state = { batches: batches as ReturnType<typeof batch>[] }
  const calls = mockServer((path, method, url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    const sync = path.replace('/api/shelfaware/v1/sync', '')
    if (sync === path) return [200, { results: [], media_types: [] }]
    if (method === 'GET') {
      if (sync === '/batches/') return [200, { results: state.batches }]
      if (sync === '/review/' || /^\/batches\/\d+\/review\/$/.test(sync)) return [200, review]
      if (/^\/batches\/\d+\/titles\/\d+\/viewings\/$/.test(sync)) {
        return [200, { ...title({ id: 2 }), pickable: true, viewings: picking }]
      }
      if (sync === '/episodes/') return [200, season(Number(url.searchParams.get('season') ?? 1))]
      if (sync === '/links/') return [200, { results: links }]
      if (sync === '/imports/') return [200, { logins: [], schedules: [], results: [] }]
      if (sync === '/imports/history/') return [200, { results: [], more: false }]
      if (sync === '/steam/') return [200, { account: null, scheduled_import: false }]
      if (sync === '/search/') return [200, { results: [candidate(url.searchParams.get('media') ?? '', 2001)] }]
      return [200, { ...state.batches[0], titles }]
    }
    if (sync === '/files/netflix/') {
      sent.push([method, sync, null])
      const answer = upload.shift() ?? [400, { detail: 'format' }]
      const made = (answer[1] as { batch?: ReturnType<typeof batch> }).batch
      if (made) state.batches = [made]
      return answer
    }
    sent.push([method, sync, body ? JSON.parse(body) : null])
    if (sync.endsWith('/confirm/')) {
      state.batches = [batch({ stage: 'done', confirmed: true, counts: counts({ total: 3, recorded: 3 }) })]
      return [200, state.batches[0]]
    }
    if (method === 'DELETE' && sync.startsWith('/batches/')) {
      state.batches = [batch({ stage: 'undone', counts: counts() })]
      return [200, { kept: 2 }]
    }
    if (sync.startsWith('/titles/')) return [200, title()]
    return [204]
  })
  return { calls, sent }
}

const uploaded = (more: object = {}): object => ({
  batch: null,
  needs: null,
  profiles: [],
  date_orders: [],
  unreadable_lines: [],
  ...more,
})

const file = () => new File(['Title,Date\n'], 'historico.csv', { type: 'text/csv' })

/**
 * O jsdom não deixa o `Request` ler os bytes de um arquivo: no lugar do FormData,
 * um que só anota os campos, para conferir o que seria enviado.
 */
function recordForms() {
  const forms: [string, string][][] = []
  vi.stubGlobal(
    'FormData',
    class {
      fields: [string, string][] = []
      constructor() {
        forms.push(this.fields)
      }
      append(name: string, value: string | File) {
        this.fields.push([name, typeof value === 'string' ? value : value.name])
      }
    },
  )
  return forms
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// O painel da Netflix, aberto na aba da extensão.
const NETFLIX = '/app/sincronizacao?service=netflix'

/** A aba do arquivo, no painel da Netflix. */
const fileTab = async () => userEvent.click(await screen.findByRole('tab', { name: 'Arquivo' }))

/** A parte dos navegadores sozinha, ouvindo a extensão como o cartão faz. */
function Alone() {
  return <Connections extension={useExtension()} service="netflix" />
}

describe('sync', () => {
  it('is in the menu and says how to get the file', async () => {
    server()
    await renderApp('/app/')
    const [menu] = await screen.findAllByRole('navigation', { name: 'Menu principal' })
    await userEvent.click(within(menu).getByRole('link', { name: 'Sincronização' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Sincronização' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Para revisar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Gerenciar Netflix' }))
    await fileTab()
    expect(await screen.findByRole('link', { name: 'Abrir a atividade na Netflix' })).toHaveAttribute(
      'href',
      'https://www.netflix.com/viewingactivity',
    )
    expect(screen.getByText(/Cada perfil tem o seu próprio arquivo/)).toBeInTheDocument()
  })

  it('shows every service in the grid, with the Yamtrack ones leading to its page', async () => {
    server({ links: [] })
    await renderApp('/app/sincronizacao')

    const grid = within(await screen.findByRole('region', { name: 'Serviços' }))
    expect(grid.getAllByRole('listitem').map((card) => card.getAttribute('aria-label'))).toEqual([
      'Netflix',
      'Crunchyroll',
      'Letterboxd',
      'Steam',
      'Trakt',
      'SIMKL',
      'MyAnimeList',
      'AniList',
      'Kitsu',
      'HowLongToBeat',
      'IMDb',
      'Goodreads',
      'CSV do Yamtrack',
    ])
    // Nenhum cartão sai do app: cada um abre o seu painel.
    expect(grid.queryByRole('link')).not.toBeInTheDocument()
    // Um botão por cartão; o Letterboxd e o CSV têm importar e exportar.
    const cards = grid.getByRole('list')
    expect(within(cards).getAllByRole('button')).toHaveLength(15)
    expect(await grid.findByText('Não conectada')).toBeInTheDocument()
    expect(within(grid.getByRole('listitem', { name: 'Netflix' })).getByText('Ainda não usado')).toBeInTheDocument()
  })

  it('leaves only the cards of the chosen media, several at once', async () => {
    server()
    await renderApp('/app/sincronizacao')

    const grid = within(await screen.findByRole('region', { name: 'Serviços' }))
    const chips = within(grid.getByRole('group', { name: 'Mostrar serviços de' }))
    const shown = () => within(grid.getByRole('list')).getAllByRole('listitem').map((card) => card.getAttribute('aria-label'))
    // Os livros e os mangás estão desligados nas preferências.
    expect(chips.queryByRole('button', { name: 'Livros' })).not.toBeInTheDocument()

    await userEvent.click(chips.getByRole('button', { name: 'Jogos' }))
    expect(shown()).toEqual(['Steam', 'HowLongToBeat', 'CSV do Yamtrack'])
    expect(chips.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(chips.getByRole('button', { name: 'Filmes' }))
    expect(shown()).toEqual(['Netflix', 'Letterboxd', 'Steam', 'Trakt', 'SIMKL', 'HowLongToBeat', 'IMDb', 'CSV do Yamtrack'])

    // Desligar o último volta a mostrar tudo.
    await userEvent.click(chips.getByRole('button', { name: 'Filmes' }))
    await userEvent.click(chips.getByRole('button', { name: 'Jogos' }))
    expect(shown()).toHaveLength(13)
    await userEvent.click(chips.getByRole('button', { name: 'Animes' }))
    await userEvent.click(chips.getByRole('button', { name: 'Todas' }))
    expect(shown()).toHaveLength(13)
  })

  it('offers the CSV of the library to take away', async () => {
    server()
    const { history } = await renderApp('/app/sincronizacao')

    await userEvent.click(await screen.findByRole('button', { name: 'Exportar CSV do Yamtrack' }))

    const panel = within(await screen.findByRole('dialog', { name: 'CSV do Yamtrack' }))
    expect(history.location.search).toContain('tab=export')
    expect(panel.getByRole('link', { name: 'Baixar o CSV' })).toHaveAttribute('href', expect.stringMatching(/\/export\/csv$/))
    await userEvent.click(panel.getByRole('tab', { name: 'Importar' }))
    expect(panel.getByLabelText('Arquivo', { selector: 'input' })).toBeInTheDocument()
  })

  it('says on the card that a browser needs attention', async () => {
    server({
      links: [
        {
          id: 1,
          name: 'Firefox',
          created_at: '2026-12-20T12:00:00-03:00',
          last_used_at: '2026-12-24T12:00:00-03:00',
          services: [
            { service: 'netflix', profile: '', state: 'needs_login', checked_at: '2026-12-24T12:00:00-03:00', last_viewing_at: null },
          ],
        },
      ],
    })
    await renderApp('/app/sincronizacao')

    const card = within(await screen.findByRole('listitem', { name: 'Netflix' }))
    expect(await card.findByText('Precisa da sua atenção')).toBeInTheDocument()
  })

  it('keeps the trouble of each service on its own card and panel', async () => {
    const at = '2026-12-24T12:00:00-03:00'
    const said = (service: string, state: string) => ({ service, profile: '', state, checked_at: at, last_viewing_at: null })
    server({
      links: [link({ services: [said('netflix', 'ok'), said('crunchyroll', 'changed')] })],
    })
    await renderApp('/app/sincronizacao?service=crunchyroll')

    const panel = within(await screen.findByRole('dialog', { name: 'Crunchyroll' }))
    expect(await panel.findByText(/Crunchyroll: o serviço mudou/)).toBeInTheDocument()
    expect(panel.queryByText(/Netflix/)).not.toBeInTheDocument()
    // O Crunchyroll não tem arquivo para mandar.
    expect(panel.queryByRole('link', { name: 'Abrir a atividade na Netflix' })).not.toBeInTheDocument()
    await userEvent.click(panel.getByRole('button', { name: 'Fechar' }))

    const card = (name: string) => within(screen.getByRole('listitem', { name }))
    expect(card('Crunchyroll').getByText('Precisa da sua atenção')).toBeInTheDocument()
    expect(card('Netflix').getByText('1 navegador conectado')).toBeInTheDocument()
  })

  it('keeps the open panel in the address, and closing returns to the card', async () => {
    server()
    const { history } = await renderApp('/app/sincronizacao')

    const open = await screen.findByRole('button', { name: 'Gerenciar Netflix' })
    await userEvent.click(open)
    const panel = await screen.findByRole('dialog', { name: 'Netflix' })
    expect(history.location.search).toContain('service=netflix')
    await userEvent.click(within(panel).getByRole('button', { name: 'Fechar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(history.location.search).not.toContain('service')
    expect(screen.getByRole('button', { name: 'Gerenciar Netflix' })).toHaveFocus()
  })

  it('asks how the dates are written, then shows the preview', async () => {
    const examples = [{ written: '03/04/2025', date: '2025-04-03' }]
    const forms = recordForms()
    server({
      upload: [
        [200, uploaded({ needs: 'date_order', date_orders: [{ value: 'dmy', examples }] })],
        [201, uploaded({ batch: batch() })],
      ],
      titles: [row()],
    })
    await renderApp(NETFLIX)
    await fileTab()

    await userEvent.upload(await screen.findByLabelText(/Escolher arquivo/), file())
    await userEvent.click(await screen.findByRole('radio', { name: /Dia antes do mês/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByRole('button', { name: 'Gravar na biblioteca' })).toBeInTheDocument()
    const sent = [
      ['file', 'historico.csv'],
      ['language', 'pt-BR'],
    ]
    expect(forms).toEqual([sent, [sent[0], ['date_order', 'dmy'], sent[1]]])
  })

  it('says what is wrong with a file', async () => {
    recordForms()
    server({ upload: [[400, { detail: 'zip' }]] })
    await renderApp(NETFLIX)
    await fileTab()

    await userEvent.upload(await screen.findByLabelText(/Escolher arquivo/), file())

    expect(await screen.findByRole('alert')).toHaveTextContent('envie só o arquivo ViewingActivity.csv')
  })

  it('shows the dates of the preview and leaves one out', async () => {
    const days = [{ day: '2026-10-09', count: 27, left_out: 0 }]
    const { sent } = server({ batches: [batch()], titles: [row({ days })] })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByText(/27 registros no mesmo dia/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Não gravar .* de Escuro$/ }))

    await waitFor(() =>
      expect(sent).toEqual([['POST', '/batches/3/days/', { title: 8, day: '2026-10-09', record: false }]]),
    )
  })

  it('shows what will be recorded and records only when asked', async () => {
    const { sent } = server({
      batches: [batch({ counts: counts({ total: 4, ready: 3, movies: 1, present: 1, rewatch: 2 }) })],
      titles: [
        row({ id: 7, name: 'Aurora', matched_title: 'Aurora' }),
        row({ status_change: 'Paused' }),
      ],
    })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByText('1 filme · 2 episódios')).toBeInTheDocument()
    expect(screen.getByText(/não diz quanto foi assistido/)).toBeInTheDocument()
    // O que se viu de novo entra sem perguntar: só é contado à parte.
    expect(screen.getByText('Destes, vistos de novo').nextSibling).toHaveTextContent('2')
    expect(screen.queryByText(/O que está em dúvida/)).not.toBeInTheDocument()
    expect(screen.getByText('Hoje está “Pausado”, e o status vai mudar.')).toBeInTheDocument()
    // O que muda de status vem primeiro.
    expect(screen.getAllByRole('button', { name: /^Corrigir:/ }).map((one) => one.getAttribute('aria-label'))).toEqual([
      'Corrigir: Escuro',
      'Corrigir: Aurora',
    ])
    expect(sent).toEqual([])

    await userEvent.click(screen.getByRole('button', { name: 'Gravar na biblioteca' }))

    expect(await screen.findByRole('button', { name: 'Desfazer importação' })).toBeInTheDocument()
    expect(sent).toEqual([['POST', '/batches/3/confirm/', null]])
  })

  it('follows the job while it runs', async () => {
    server({ batches: [batch({ stage: 'recognising', progress: { done: 1, total: 4 } })] })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByRole('progressbar', { name: 'Reconhecendo os títulos' })).toHaveValue(1)
    expect(screen.getByText('1 de 4')).toBeInTheDocument()
    expect(screen.getByText(/Pode fechar esta tela/)).toBeInTheDocument()
  })

  it('takes an import back after asking', async () => {
    const { sent } = server({
      batches: [batch({ stage: 'done', confirmed: true, counts: counts({ total: 3, recorded: 3 }) })],
      titles: [row({ ready: 0, recorded: 3 })],
    })
    await renderApp('/app/sincronizacao?batch=3')

    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer importação' }))
    // O que já foi gravado não se ignora por aqui.
    expect(screen.queryByRole('button', { name: /^Ignorar:/ })).not.toBeInTheDocument()
    expect(sent).toEqual([])
    const asked = screen.getByRole('dialog', { name: 'Desfazer a importação?' })
    await userEvent.click(within(asked).getByRole('button', { name: 'Desfazer importação' }))

    expect(await screen.findByText('Importação desfeita. 2 edições posteriores foram mantidas.')).toBeInTheDocument()
    expect(sent).toEqual([['DELETE', '/batches/3/', null]])
  })

  it('brings back an import of the extension that was undone', async () => {
    const { sent } = server({ batches: [batch({ origin: 'extension', stage: 'undone', restorable: true, counts: counts() })] })
    await renderApp('/app/sincronizacao?batch=3')

    await userEvent.click(await screen.findByRole('button', { name: 'Trazer de novo' }))

    await waitFor(() => expect(sent).toEqual([['POST', '/batches/3/restore/', null]]))
  })

  it('corrects a title with one found in the catalogue', async () => {
    const { calls, sent } = server({ batches: [batch()], titles: [row()] })
    await renderApp('/app/sincronizacao?batch=3')

    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir: Escuro' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Filmes' }))
    expect(await within(dialog).findByText('Retorno (2001)')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'É este: Retorno (2001)' }))

    expect(calls).toContain('GET /api/shelfaware/v1/sync/search/?media=movie&q=Escuro&language=pt-BR')
    await waitFor(() =>
      expect(sent).toEqual([['POST', '/titles/8/', { action: 'choose', media_type: 'movie', media_id: 'movie' }]]),
    )
  })

  const doubts = {
    titles: [
      {
        ...title({ id: 1, name: 'Retorno', match: 'review', matched_title: '', media_id: null }),
        amount: 2,
        candidates: [candidate('3', 2020)],
      },
    ],
    episodes: [{ ...title({ id: 2 }), viewings: [viewing(21, { season: 1, episode_name: 'Nome Trocado' })] }],
    ignored: [title({ id: 5, name: 'Deserto', match: 'ignored' })],
  }

  it('answers the doubts of one import, one at a time', async () => {
    const { sent } = server({
      batches: [batch({ doubts: 2 })],
      review: doubts,
      picking: [toPick(21, { suggestion: episode(2), reason: 'number' })],
    })
    const { history } = await renderApp('/app/sincronizacao')

    const strip = within(await screen.findByRole('region', { name: 'O que espera você' }))
    expect(strip.getByText('1 importação para conferir e 2 itens para revisar')).toBeInTheDocument()
    await userEvent.click(strip.getByRole('link', { name: 'Revisar' }))
    const window = within(await screen.findByRole('dialog', { name: 'Para revisar' }))
    expect(history.location.search).toContain('review=3')

    await userEvent.click(await window.findByRole('button', { name: 'É este: Retorno (2020)' }))
    await userEvent.click(within(window.getByRole('navigation')).getByRole('button', { name: /Escuro/ }))
    expect(await window.findByText('Mesmo número')).toBeInTheDocument()
    await userEvent.click(window.getByRole('button', { name: 'Confirmar 1 episódio' }))
    await userEvent.click(window.getByRole('button', { name: /Continuar depois|Concluir/ }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sent).toEqual([
      ['POST', '/titles/1/', { action: 'choose', media_type: 'movie', media_id: '3' }],
      ['POST', '/viewings/', { action: 'pick', picks: [{ id: 21, source: 'tmdb', media_id: '10', season: 1, episode: 2 }] }],
    ])
  })

  it('picks an episode by its name, the next ones following, and leaves one out', async () => {
    const { sent } = server({
      batches: [batch({ doubts: 1, stage: 'done' })],
      review: { ...NOTHING, episodes: [{ ...title({ id: 2 }), viewings: [viewing(21), viewing(22), viewing(23)] }] },
      picking: [toPick(21), toPick(22), toPick(23)],
    })
    await renderApp('/app/sincronizacao?review=3')
    const window = within(await screen.findByRole('dialog', { name: 'Para revisar' }))

    expect(await window.findByRole('button', { name: 'Faltam escolher 3' })).toBeDisabled()
    await userEvent.click(window.getByRole('button', { name: /^Escolher o episódio de Nome 21/ }))
    await userEvent.click(await window.findByRole('button', { name: /Capítulo 2/ }))
    // O seguinte toma o episódio seguinte; a temporada acaba antes do terceiro.
    expect(window.getByRole('button', { name: 'Falta escolher 1' })).toBeDisabled()
    await userEvent.click(window.getByRole('button', { name: /^Escolher o episódio de Nome 23/ }))
    await userEvent.click(window.getByRole('button', { name: /^Não gravar Nome 23/ }))
    await userEvent.click(window.getByRole('button', { name: 'Confirmar 2 episódios' }))

    await waitFor(() =>
      expect(sent).toEqual([
        ['POST', '/viewings/', { action: 'skip', ids: [23] }],
        [
          'POST',
          '/viewings/',
          {
            action: 'pick',
            picks: [
              { id: 21, source: 'tmdb', media_id: '10', season: 1, episode: 2 },
              { id: 22, source: 'tmdb', media_id: '10', season: 1, episode: 3 },
            ],
          },
        ],
      ]),
    )
  })

  it('swaps a recognised episode in the preview, saving only what changed', async () => {
    const { sent } = server({
      batches: [batch()],
      titles: [row({ id: 2 })],
      picking: [
        toPick(31, { state: 'ready', current: episode(1) }),
        toPick(32, { state: 'ready', current: episode(2) }),
      ],
    })
    await renderApp('/app/sincronizacao?batch=3')

    await userEvent.click(await screen.findByRole('button', { name: 'Ver episódios de Escuro' }))
    const window = within(await screen.findByRole('dialog', { name: 'Episódios de Escuro' }))
    expect(await window.findByRole('button', { name: 'Nada para confirmar' })).toBeDisabled()
    await userEvent.click(window.getByRole('button', { name: /^Trocar o episódio de Nome 32/ }))
    await userEvent.click(window.getByRole('checkbox', { name: 'Seguir a ordem nos próximos' }))
    await userEvent.click(await window.findByRole('button', { name: /Capítulo 3/ }))
    await userEvent.click(window.getByRole('button', { name: 'Confirmar 1 episódio' }))

    await waitFor(() =>
      expect(sent).toEqual([
        ['POST', '/viewings/', { action: 'pick', picks: [{ id: 32, source: 'tmdb', media_id: '10', season: 1, episode: 3 }] }],
      ]),
    )
  })

  it('says when a sync was approved by itself', async () => {
    server({
      batches: [batch({ origin: 'extension', stage: 'done', confirmed: true, approval: 'auto', counts: counts({ total: 3, recorded: 3 }) })],
    })
    await renderApp('/app/sincronizacao')

    expect(await screen.findByText(/Aprovada sozinha/)).toBeInTheDocument()
  })

  it('says why a sync did not go by itself', async () => {
    server({
      batches: [batch({ origin: 'extension', stage: 'preview', approval: 'dates', counts: counts({ total: 2, ready: 2 }) })],
    })
    await renderApp('/app/sincronizacao?batch=1')

    expect(await screen.findByText(/menos de 5 minutos/)).toBeInTheDocument()
  })

  it('brings back an ignored title from its tab of the history', async () => {
    const { sent } = server({ review: doubts })
    await renderApp('/app/sincronizacao')

    await userEvent.click(await screen.findByRole('tab', { name: 'Ignorados (1)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Restaurar: Deserto' }))

    await waitFor(() => expect(sent).toEqual([['POST', '/titles/5/', { action: 'restore' }]]))
  })

  it('erases what was received, after asking', async () => {
    const { sent } = server({ batches: [batch({ stage: 'done', confirmed: true })] })
    await renderApp('/app/sincronizacao')

    await userEvent.click(await screen.findByRole('button', { name: 'Apagar dados recebidos' }))
    const dialog = screen.getByRole('dialog')
    expect(sent).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apagar dados recebidos' }))

    expect(await screen.findByText('Dados apagados.')).toBeInTheDocument()
    expect(sent).toEqual([['DELETE', '/data/', null]])
  })
})

const link = (more: object = {}) => ({
  id: 1,
  name: 'Firefox de casa',
  created_at: '2026-01-05T12:00:00-03:00',
  last_used_at: new Date().toISOString(),
  services: [
    {
      service: 'netflix',
      profile: 'p1',
      state: 'needs_login',
      checked_at: '2026-01-05T12:00:00-03:00',
      last_viewing_at: '2026-01-04T21:00:00-03:00',
    },
  ],
  ...more,
})

describe('connected browsers', () => {
  it('say how to install the extension when none answers, with no error', async () => {
    server()
    await renderApp(NETFLIX)

    expect(await screen.findByRole('button', { name: 'Conectar extensão' })).toBeInTheDocument()
    expect(await screen.findByText(/extension\/README\.md/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sincronizar agora' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('show what each one said, and which has been silent', async () => {
    server({
      links: [
        link(),
        link({ id: 2, name: '', last_used_at: '2026-01-05T12:00:00-03:00', services: [] }),
      ],
    })
    await renderApp(NETFLIX)

    expect(await screen.findByText('Firefox de casa')).toBeInTheDocument()
    expect(screen.getByText(/Netflix: precisa entrar de novo · visto até 4 de jan/)).toBeInTheDocument()
    expect(screen.getByText('Navegador sem nome')).toBeInTheDocument()
    expect(screen.getByText(/Sem notícias desde 5 de jan/)).toBeInTheDocument()
  })

  it('are disconnected only when confirmed', async () => {
    const { sent } = server({ links: [link()] })
    await renderApp(NETFLIX)

    await userEvent.click(await screen.findByRole('button', { name: 'Desconectar: Firefox de casa' }))
    const dialog = await screen.findByRole('dialog', { name: 'Desconectar este navegador?' })
    expect(sent).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Desconectar' }))

    await waitFor(() => expect(sent).toEqual([['DELETE', '/links/1/', null]]))
  })

  it('show the code until the browser that used it appears', async () => {
    const links: object[] = []
    mockServer((_path, method) =>
      method === 'POST'
        ? [201, { code: 'ABCDE23456', expires_at: new Date(Date.now() + 600_000).toISOString() }]
        : [200, { results: links }],
    )
    await i18n.changeLanguage('pt-BR')
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Alone />
      </QueryClientProvider>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Conectar extensão' }))
    expect(await screen.findByText('ABCDE23456')).toBeInTheDocument()
    links.push(link())

    expect(await screen.findByText('Firefox de casa', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText('ABCDE23456')).not.toBeInTheDocument()
  }, 10_000)
})

/** Uma extensão de mentira: anota o que a página pede e diz o que se mandar. */
function fakeExtension(state: { connected: boolean; running?: boolean; services?: object[] } | null) {
  const asked: { type: string; code?: string }[] = []
  const dispatch = (message: object, from: object = {}) => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'shelfaware-extension', protocol: 1, ...message },
        origin: window.location.origin,
        source: window,
        ...from,
      }),
    )
  }
  const tell = (message: object, from?: object) => act(async () => dispatch(message, from))
  const said = state && { type: 'state', running: false, version: '0.1.0', services: [], ...state }
  vi.spyOn(window, 'postMessage').mockImplementation((data: { source?: string; type: string }) => {
    if (data.source !== 'shelfaware-page') return
    asked.push(data)
    // Fora do act: chega sozinha, como a resposta de verdade.
    if (data.type === 'hello' && said) setTimeout(() => dispatch(said))
  })
  return { asked, tell, said }
}

describe('the extension of this browser', () => {
  const sync = () => screen.findByRole('button', { name: 'Sincronizar agora' })

  const netflix = { id: 'netflix', name: 'Netflix', state: 'ok', lastSyncAt: null, on: true, profile: 'Perfil Um' }

  it('syncs from the screen, shows the progress and then what arrived', async () => {
    const extension = fakeExtension({ connected: true, services: [netflix] })
    const { calls } = server()
    await renderApp(NETFLIX)

    await userEvent.click(await sync())
    expect(extension.asked.map((one) => one.type)).toEqual(['hello', 'sync'])

    await extension.tell({ ...extension.said, running: true })
    expect(screen.getByRole('button', { name: 'Sincronizando…' })).toBeDisabled()
    await extension.tell({ type: 'progress', service: 'netflix', read: 40 })
    expect(screen.getByText('Lidos do histórico da Netflix: 40')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar sincronização' }))
    expect(extension.asked.at(-1)).toMatchObject({ type: 'cancel' })

    const before = calls.filter((call) => call.includes('/sync/batches/?')).length
    await extension.tell({ type: 'done', ok: true })
    await waitFor(() => expect(calls.filter((call) => call.includes('/sync/batches/?')).length).toBeGreaterThan(before))
    await extension.tell(extension.said!)
    expect(screen.queryByText('Lidos do histórico da Netflix: 40')).not.toBeInTheDocument()
  })

  it('says to update an extension that does not know the service', async () => {
    fakeExtension({ connected: true, services: [netflix] })
    server()
    await renderApp('/app/sincronizacao?service=crunchyroll')

    expect(await screen.findByText(/não lê a Crunchyroll/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sincronizar agora' })).not.toBeInTheDocument()
  })

  it('shows only the service of the panel', async () => {
    const crunchyroll = { ...netflix, id: 'crunchyroll', name: 'Crunchyroll', state: 'needs_login' }
    const extension = fakeExtension({ connected: true, services: [netflix, crunchyroll] })
    server()
    await renderApp('/app/sincronizacao?service=crunchyroll')

    expect(await screen.findByText('Crunchyroll pede para entrar de novo.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(extension.asked.at(-1)).toMatchObject({ type: 'open-login', service: 'crunchyroll' })
    await extension.tell({ ...extension.said, running: true })
    await extension.tell({ type: 'progress', service: 'netflix', read: 40 })
    expect(screen.queryByText(/Lidos do histórico/)).not.toBeInTheDocument()
  })

  it('ignores who is not the bridge of this page', async () => {
    const extension = fakeExtension(null)
    server()
    await renderApp(NETFLIX)
    await screen.findByRole('button', { name: 'Conectar extensão' })
    const state = { type: 'state', connected: true, running: false, version: '0.1.0', services: [] }

    await extension.tell(state, { origin: 'https://evil.test' })
    await extension.tell(state, { source: null })
    await extension.tell({ ...state, protocol: 2 })

    expect(screen.queryByRole('button', { name: 'Sincronizar agora' })).not.toBeInTheDocument()
  })

  it('gets the code by itself when it has no key', async () => {
    const extension = fakeExtension({ connected: false })
    mockServer((_path, method) =>
      method === 'POST'
        ? [201, { code: 'ABCDE23456', expires_at: new Date(Date.now() + 600_000).toISOString() }]
        : [200, { results: [] }],
    )
    await i18n.changeLanguage('pt-BR')
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Alone />
      </QueryClientProvider>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Conectar extensão' }))

    // É deste elemento que a janela da extensão lê o código.
    expect(await screen.findByText('ABCDE23456')).toHaveAttribute('data-shelfaware-code')
    expect(extension.asked).toContainEqual(expect.objectContaining({ type: 'pair', code: 'ABCDE23456' }))
  })

  it('asks to reload when the bridge stops answering', async () => {
    fakeExtension({ connected: true, services: [netflix] })
    server()
    await renderApp(NETFLIX)

    await userEvent.click(await sync())

    expect(await screen.findByText(/Recarregue a página/, {}, { timeout: 5000 })).toBeInTheDocument()
  }, 10_000)

  it('asks for a new login of the service that needs it', async () => {
    const extension = fakeExtension({ connected: true, services: [netflix] })
    server()
    await renderApp(NETFLIX)
    await sync()

    await extension.tell({ ...extension.said, services: [{ ...netflix, state: 'needs_login' }] })
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByText('Netflix pede para entrar de novo.')).toBeInTheDocument()
    expect(extension.asked.at(-1)).toMatchObject({ type: 'open-login', service: 'netflix' })
  })
})

describe('a service of the extension', () => {
  const off = { id: 'netflix', name: 'Netflix', state: 'ok', lastSyncAt: null, on: false, profile: null }
  const on = { ...off, on: true, profile: 'Perfil Um' }

  it('is turned on in the extension, with nothing to sync before', async () => {
    fakeExtension({ connected: true, services: [off] })
    server()
    await renderApp(NETFLIX)

    expect(await screen.findByText('Para ligar a Netflix, clique no ícone da extensão.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sincronizar agora' })).not.toBeInTheDocument()
  })

  it.each([
    ['other_profile', /troque para o perfil “Perfil Um”/],
    ['changed', /envie o arquivo do histórico/],
    ['refused', /só tenta de novo amanhã/],
    ['offline', /não respondeu. A extensão tenta/],
  ])('says what happened: %s', async (state, words) => {
    fakeExtension({ connected: true, services: [{ ...on, state }] })
    server()
    await renderApp(NETFLIX)

    expect(await screen.findByText(words)).toBeInTheDocument()
  })
})

describe('the card of a service of the extension', () => {
  const service = { id: 'crunchyroll', name: 'Crunchyroll', state: 'ok', lastSyncAt: null, on: true, profile: 'P' }
  const said = (more: object) =>
    link({
      services: [
        {
          service: 'crunchyroll',
          profile: 'p1',
          state: 'ok',
          checked_at: '2026-12-28T12:16:00-03:00',
          last_viewing_at: null,
          synced_at: '2026-12-28T12:16:00-03:00',
          new: 0,
          undone: 0,
          batch_id: null,
          ...more,
        },
      ],
    })
  const card = async () => within(await screen.findByRole('listitem', { name: 'Crunchyroll' }))

  it('syncs from the card', async () => {
    const extension = fakeExtension({ connected: true, services: [service] })
    server()
    await renderApp('/app/sincronizacao')

    await userEvent.click(await screen.findByRole('button', { name: 'Sincronizar agora: Crunchyroll' }))

    expect(extension.asked.at(-1)).toMatchObject({ type: 'sync' })
    await extension.tell({ ...extension.said, running: true })
    await extension.tell({ type: 'progress', service: 'crunchyroll', read: 40 })
    expect((await card()).getByText('Lendo o histórico: 40')).toBeInTheDocument()
  })

  it('says that nothing is new, and how many were undone before', async () => {
    server({ links: [said({ undone: 3 })], batches: [batch({ service: 'crunchyroll', stage: 'undone', restorable: true })] })
    await renderApp('/app/sincronizacao')

    const found = await card()
    expect(await found.findByText('Nada novo')).toBeInTheDocument()
    expect(found.getByText(/3 desfeitos antes não voltam sozinhos/)).toBeInTheDocument()
    expect(found.getByRole('link', { name: 'Trazer de volta' })).toHaveAttribute('href', expect.stringContaining('batch=3'))
  })

  it('says how what is new went on', async () => {
    server({
      links: [said({ new: 2, batch_id: 3 })],
      batches: [batch({ service: 'crunchyroll', stage: 'done', approval: 'auto' })],
    })
    await renderApp('/app/sincronizacao')

    expect(await (await card()).findByText('2 novos, gravado sozinho')).toBeInTheDocument()
  })

  it('says that a service turned off does not sync', async () => {
    fakeExtension({ connected: true, services: [{ ...service, on: false }] })
    server()
    await renderApp('/app/sincronizacao')

    expect(await (await card()).findByText(/Não sincroniza/)).toBeInTheDocument()
  })

  it('brings an undone import back to be approved', async () => {
    const { sent } = server({
      batches: [batch({ origin: 'extension', stage: 'undone', restorable: true, trusted: true, counts: counts() })],
    })
    await renderApp('/app/sincronizacao?batch=3')

    await userEvent.click(await screen.findByRole('button', { name: 'Trazer e aprovar se estiver tudo certo' }))

    await waitFor(() => expect(sent).toEqual([['POST', '/batches/3/restore/', { auto: true }]]))
  })
})

describe('imports of the extension', () => {
  it('warn that abandoned titles of Netflix may be among them', async () => {
    server({ batches: [batch({ origin: 'extension', service: 'netflix' })] })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByText(/um título abandonado pode aparecer como assistido/)).toBeInTheDocument()
  })

  it('say they are still arriving', async () => {
    server({
      batches: [
        batch({ origin: 'extension', stage: 'receiving', counts: counts({ total: 40 }), progress: { done: 40, total: 40 } }),
      ],
    })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByText('Recebendo da extensão')).toBeInTheDocument()
    expect(screen.getByText('Já chegaram: 40')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('say which one is only the trial', async () => {
    server({ batches: [batch({ origin: 'extension', service: 'trial' })] })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByRole('heading', { name: /Importação de .* · Teste/ })).toBeInTheDocument()
  })

  it('warn that what is discarded is not sent again', async () => {
    server({ batches: [batch({ origin: 'extension' })] })
    await renderApp('/app/sincronizacao?batch=3')

    await userEvent.click(await screen.findByRole('button', { name: 'Descartar importação' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('A extensão não envia estes itens de novo')
  })
})
