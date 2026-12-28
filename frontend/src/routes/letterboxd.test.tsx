import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ME, mockServer, renderApp } from '../test-app'

// Todos os nomes são inventados.
const counts = {
  total: 2,
  ready: 1,
  recorded: 0,
  present: 1,
  rewatch: 0,
  dated: 0,
  review: 0,
  unfinished: 0,
  ignored: 0,
  disabled: 0,
  series: 1,
  wanted: 0,
  movies: 1,
  recorded_movies: 0,
}

const batch = {
  id: 5,
  service: 'letterboxd',
  origin: 'file',
  stage: 'preview',
  error: '',
  created_at: '2026-12-27T12:00:00-03:00',
  confirmed: false,
  approval: '',
  restorable: false,
  repeated: 0,
  invalid: 0,
  counts,
  progress: { done: 2, total: 2 },
}

const series = {
  id: 9,
  name: 'Uma Série',
  named_kind: 'unknown',
  match: 'matched',
  media_type: 'tv',
  media_id: '10',
  matched_title: 'Uma Série',
  matched_year: 2001,
  image: null,
  ...counts,
  ready: 0,
  present: 0,
  status_change: null,
  days: [],
}

const found = {
  films: 3,
  diary: 2,
  watchlist: 1,
  left_anime: 0,
  left_manual: 0,
  crowded: [],
  parts: 1,
  watchlist_parts: 1,
}

function server({ upload = [201, { batch }] as [number, object] } = {}) {
  const sent: [string, unknown][] = []
  const calls = mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    if (path.endsWith('/export/letterboxd/')) return [200, found]
    const sync = path.replace('/api/shelfaware/v1/sync', '')
    if (sync === path) return [200, { results: [], media_types: [] }]
    if (method === 'POST') {
      if (sync === '/files/letterboxd/') return upload
      sent.push([sync, JSON.parse(body)])
      return [204]
    }
    if (sync === '/batches/5/letterboxd/') {
      return [
        200,
        { marked: 2, fix_dates: false, ratings: [{ title: 9, name: 'Um Filme', here: 9, there: 4, take: false }] },
      ]
    }
    if (sync === '/batches/5/') return [200, { ...batch, titles: [series] }]
    if (sync === '/batches/') return [200, { results: [] }]
    if (sync === '/review/') return [200, { titles: [], episodes: [], ignored: [] }]
    if (sync === '/links/') return [200, { results: [] }]
    if (sync === '/imports/') return [200, { logins: [], schedules: [], results: [] }]
    if (sync === '/imports/history/') return [200, { results: [], more: false }]
    return [200, { account: null, scheduled_import: false }]
  })
  return { calls, sent }
}

/**
 * O jsdom não deixa o `Request` ler os bytes de um arquivo: no lugar do FormData,
 * um que só anota os nomes dos campos.
 */
beforeEach(() => {
  vi.stubGlobal(
    'FormData',
    class {
      fields: string[] = []
      append(name: string) {
        this.fields.push(name)
      }
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

const PANEL = '/app/sincronizacao?service=letterboxd'
const EXPORT = `${PANEL}&tab=export`
const zip = () => new File(['x'], 'letterboxd.zip', { type: 'application/zip' })

it('sends the zip and opens the preview', async () => {
  server()
  const { history } = await renderApp(PANEL)
  const panel = await screen.findByRole('dialog', { name: 'Letterboxd' })

  await userEvent.upload(within(panel).getByLabelText('Escolher o .zip'), zip())

  await waitFor(() => expect(history.location.search).toContain('batch=5'))
})

it('says why a file was refused', async () => {
  server({ upload: [400, { detail: 'format' }] })
  await renderApp(PANEL)
  const panel = await screen.findByRole('dialog', { name: 'Letterboxd' })

  await userEvent.upload(within(panel).getByLabelText('Escolher o .zip'), zip())

  expect(await within(panel).findByRole('alert')).toHaveTextContent('Este não é o .zip')
})

it('offers the files of the export with what was chosen', async () => {
  const { calls } = server()
  await renderApp(EXPORT)
  const panel = within(await screen.findByRole('dialog', { name: 'Letterboxd' }))

  const films = await panel.findByRole('link', { name: 'Baixar os filmes assistidos' })
  expect(films).toHaveAttribute('href', expect.stringContaining('content=films&part=1&dates=true&tags=true'))
  expect(films).not.toHaveAttribute('href', expect.stringContaining('notes'))
  expect(panel.getByRole('link', { name: 'Baixar o Quero assistir (1)' })).toBeInTheDocument()

  await userEvent.click(panel.getByRole('checkbox', { name: /Anotações/ }))

  await waitFor(() => expect(calls.some((call) => call.includes('notes=true'))).toBe(true))
})

it('opens on the tab of the button that was pressed', async () => {
  server()
  await renderApp('/app/sincronizacao')

  await userEvent.click(await screen.findByRole('button', { name: 'Exportar Letterboxd' }))

  const panel = within(await screen.findByRole('dialog', { name: 'Letterboxd' }))
  expect(panel.getByRole('tab', { name: 'Exportar' })).toHaveAttribute('aria-selected', 'true')
  expect(await panel.findByText(/não se desfaz/)).toBeVisible()
  await userEvent.click(panel.getByRole('tab', { name: 'Importar' }))
  expect(panel.getByLabelText('Escolher o .zip')).toBeInTheDocument()
})

it('asks about the dates and the scores before recording', async () => {
  const { sent } = server()
  await renderApp('/app/sincronizacao?batch=5')

  await userEvent.click(await screen.findByRole('checkbox', { name: /Corrigir/ }))
  await userEvent.click(screen.getByText('Notas diferentes (1)'))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Um Filme: usar 4 do Letterboxd' }))

  await waitFor(() =>
    expect(sent).toEqual([
      ['/batches/5/letterboxd/', { fix_dates: true }],
      ['/batches/5/letterboxd/', { title: 9, take_rating: true }],
    ]),
  )
})

it('lists a series with a way to its page', async () => {
  server()
  await renderApp('/app/sincronizacao?batch=5')

  expect(await screen.findByRole('link', { name: 'Abrir a série Uma Série' })).toHaveAttribute(
    'href',
    '/app/titulo/tv/tmdb/10',
  )
  expect(screen.getByText('Séries (não importadas)')).toBeInTheDocument()
})
