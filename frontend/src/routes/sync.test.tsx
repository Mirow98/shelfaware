import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ME, mockServer, renderApp } from '../test-app'

// Todos os nomes são inventados.
const counts = (more: object = {}) => ({
  total: 0,
  ready: 0,
  recorded: 0,
  present: 0,
  rewatch: 0,
  review: 0,
  unfinished: 0,
  ignored: 0,
  disabled: 0,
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
  title({ ...counts({ ready: 2 }), status_change: null, ...more })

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

const NOTHING = { titles: [], episodes: [], rewatches: [], ignored: [] }

type Setup = { batches?: object[]; titles?: object[]; review?: object; upload?: [number, object][] }

function server({ batches = [], titles = [], review = NOTHING, upload = [] }: Setup = {}) {
  const sent: [string, string, unknown][] = []
  const state = { batches: batches as ReturnType<typeof batch>[] }
  const calls = mockServer((path, method, url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    const sync = path.replace('/api/shelfaware/v1/sync', '')
    if (sync === path) return [200, { results: [], media_types: [] }]
    if (method === 'GET') {
      if (sync === '/batches/') return [200, { results: state.batches }]
      if (sync === '/review/') return [200, review]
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
afterEach(() => vi.unstubAllGlobals())

describe('sync', () => {
  it('is in the menu and says how to get the file', async () => {
    server()
    await renderApp('/app/')
    const [menu] = await screen.findAllByRole('navigation', { name: 'Menu principal' })
    await userEvent.click(within(menu).getByRole('link', { name: 'Sincronização' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Sincronização' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir a atividade na Netflix' })).toHaveAttribute(
      'href',
      'https://www.netflix.com/viewingactivity',
    )
    expect(screen.getByText(/Cada perfil tem o seu próprio arquivo/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Para revisar' })).not.toBeInTheDocument()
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
    await renderApp('/app/sincronizacao')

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
    await renderApp('/app/sincronizacao')

    await userEvent.upload(await screen.findByLabelText(/Escolher arquivo/), file())

    expect(await screen.findByRole('alert')).toHaveTextContent('envie só o arquivo ViewingActivity.csv')
  })

  it('shows what will be recorded and records only when asked', async () => {
    const { sent } = server({
      batches: [batch()],
      titles: [
        row({ id: 7, name: 'Aurora', matched_title: 'Aurora' }),
        row({ status_change: 'Paused' }),
      ],
    })
    await renderApp('/app/sincronizacao?batch=3')

    expect(await screen.findByText('1 filme · 2 episódios')).toBeInTheDocument()
    expect(screen.getByText(/não diz quanto foi assistido/)).toBeInTheDocument()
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

  it('answers the doubts once per title', async () => {
    const { sent } = server({
      review: {
        titles: [
          {
            ...title({ id: 1, name: 'Retorno', match: 'review', matched_title: '', media_id: null }),
            amount: 2,
            candidates: [candidate('3', 2020)],
          },
        ],
        episodes: [{ ...title({ id: 2 }), viewings: [viewing(21, { season: 1, episode_name: 'Nome Trocado' })] }],
        rewatches: [
          { ...title({ id: 4, name: 'Aurora', matched_title: 'Aurora' }), viewings: [viewing(41), viewing(42)] },
        ],
        ignored: [title({ id: 5, name: 'Deserto', match: 'ignored' })],
      },
    })
    await renderApp('/app/sincronizacao')

    await userEvent.click(await screen.findByRole('button', { name: 'É este: Retorno (2020)' }))
    await userEvent.type(screen.getByLabelText('Número do episódio de Nome Trocado'), '2{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Contar: Aurora' }))
    await userEvent.click(screen.getByRole('button', { name: 'Não contar nenhum' }))
    await userEvent.click(screen.getByRole('button', { name: 'Restaurar: Deserto' }))

    await waitFor(() =>
      expect(sent).toEqual([
        ['POST', '/titles/1/', { action: 'choose', media_type: 'movie', media_id: '3' }],
        ['POST', '/viewings/', { action: 'episode', ids: [21], season: 1, episode: 2 }],
        ['POST', '/viewings/', { action: 'count', ids: [41, 42] }],
        ['POST', '/viewings/', { action: 'discard' }],
        ['POST', '/titles/5/', { action: 'restore' }],
      ]),
    )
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
