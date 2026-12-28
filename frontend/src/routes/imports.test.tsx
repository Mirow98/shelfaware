import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { leaveTo } from '../app/leave'
import { ME, mockServer, renderApp } from '../test-app'

vi.mock('../app/leave', () => ({ leaveTo: vi.fn() }))

const logins = (ready: boolean) =>
  ['trakt', 'simkl', 'anilist'].map((service) => ({
    service,
    ready,
    callback: `http://exemplo.local/import/${service}`,
  }))

// Todos os nomes são inventados.
const result = (more: object = {}) => ({
  id: 1,
  source: 'kitsu',
  date: '2026-12-20T12:00:00-03:00',
  state: 'done',
  summary: 'Imported 2 Anime.',
  warnings: '',
  ...more,
})

const schedule = (more: object = {}) => ({
  id: 5,
  source: 'myanimelist',
  user: 'ninguem',
  mode: 'new',
  frequency: 'daily',
  // Um fuso longe do de quem testa: vale o horário da instância.
  next_run: '2026-12-26T03:00:00+09:00',
  ...more,
})

type Setup = { results?: object[]; schedules?: object[]; refused?: [number, object]; ready?: boolean }

function server({ results = [], schedules = [], refused, ready = true }: Setup = {}) {
  const sent: [string, string][] = []
  let kept = schedules
  mockServer((path, method) => {
    if (path.endsWith('/me/')) return [200, ME]
    const sync = path.replace('/api/shelfaware/v1/sync', '')
    if (sync === path) return [200, { results: [], media_types: [] }]
    if (method === 'GET') {
      if (sync === '/imports/') return [200, { logins: logins(ready), schedules: kept, results }]
      if (sync === '/imports/history/') return [200, { results, more: false }]
      if (sync === '/steam/') return [200, { account: null, scheduled_import: false }]
      if (sync === '/review/') return [200, { titles: [], episodes: [], ignored: [] }]
      return [200, { results: [] }]
    }
    sent.push([method, sync])
    if (method === 'DELETE') {
      kept = []
      return [204]
    }
    if (sync === '/imports/login/') return refused ?? [200, { url: 'https://servico.example/oauth?state=x' }]
    return refused ?? [202, { outcome: 'queued' }]
  })
  return sent
}

/**
 * O jsdom não deixa o `Request` ler os bytes de um arquivo: no lugar do FormData,
 * um que só anota os campos, para conferir o que seria enviado.
 */
function recordForms() {
  const forms: Record<string, string>[] = []
  vi.stubGlobal(
    'FormData',
    class {
      fields: Record<string, string> = {}
      constructor() {
        forms.push(this.fields)
      }
      append(name: string, value: string | File) {
        this.fields[name] = typeof value === 'string' ? value : value.name
      }
    },
  )
  return forms
}

async function panel(service: string, name: string) {
  await renderApp(`/app/sincronizacao?service=${service}`)
  return within(await screen.findByRole('dialog', { name }))
}

const send = (dialog: ReturnType<typeof within>) => userEvent.click(dialog.getByRole('button', { name: 'Importar' }))

describe('imports by user name and by file', () => {
  it('queues a user name, closes the panel and says so', async () => {
    const forms = recordForms()
    const sent = server()
    const dialog = await panel('kitsu', 'Kitsu')

    await userEvent.type(dialog.getByLabelText('Nome ou ID de usuário'), ' ninguem ')
    await send(dialog)

    expect(await screen.findByText('Kitsu: a importação entrou na fila.')).toBeInTheDocument()
    expect(sent).toEqual([['POST', '/imports/']])
    expect(forms).toEqual([{ service: 'kitsu', mode: 'new', frequency: 'once', user: 'ninguem' }])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('sends the time only when it is scheduled', async () => {
    const forms = recordForms()
    server({ refused: [202, { outcome: 'scheduled' }] })
    const dialog = await panel('myanimelist', 'MyAnimeList')

    await userEvent.type(dialog.getByLabelText('Nome de usuário'), 'ninguem')
    await userEvent.selectOptions(dialog.getByLabelText('O que já está na biblioteca'), 'overwrite')
    expect(dialog.queryByLabelText('Horário')).not.toBeInTheDocument()
    await userEvent.selectOptions(dialog.getByLabelText('Quando'), 'daily')
    await send(dialog)

    expect(await screen.findByText('MyAnimeList: importação agendada.')).toBeInTheDocument()
    expect(forms).toEqual([
      { service: 'myanimelist', mode: 'overwrite', frequency: 'daily', time: '03:00', user: 'ninguem' },
    ])
  })

  it('takes a file once, with no schedule to choose', async () => {
    const forms = recordForms()
    server()
    const dialog = await panel('imdb', 'IMDb')

    expect(dialog.queryByLabelText('Quando')).not.toBeInTheDocument()
    await userEvent.upload(dialog.getByLabelText('Arquivo', { selector: 'input' }), new File(['a\n'], 'notas.csv', { type: 'text/csv' }))
    await send(dialog)

    expect(await screen.findByText('IMDb: a importação entrou na fila.')).toBeInTheDocument()
    expect(forms).toEqual([{ service: 'imdb', mode: 'new', frequency: 'once', file: 'notas.csv' }])
  })

  it('offers Trakt by name, by file and by login', async () => {
    server()
    const dialog = await panel('trakt', 'Trakt')

    expect(dialog.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Usuário', 'Entrar na conta', 'Arquivo'])
    expect(dialog.getByLabelText('Nome de usuário')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('tab', { name: 'Arquivo' }))
    expect(dialog.getByLabelText('Arquivo', { selector: 'input' })).toHaveAttribute('accept', '.zip')
    expect(dialog.queryByLabelText('Nome de usuário')).not.toBeInTheDocument()
  })

  it('says why nothing was queued and keeps the panel', async () => {
    server({ refused: [400, { reason: 'duplicate' }] })
    const dialog = await panel('kitsu', 'Kitsu')

    await userEvent.type(dialog.getByLabelText('Nome ou ID de usuário'), 'ninguem')
    await send(dialog)

    expect(await dialog.findByRole('alert')).toHaveTextContent('Essa importação já está agendada.')
  })

  it('says on the card how each one is', async () => {
    server({
      results: [
        result({ id: 3, source: 'trakt', state: 'running', summary: '' }),
        result({ id: 2, state: 'failed', summary: 'User not found.' }),
        result({ id: 1 }),
      ],
      schedules: [schedule()],
    })
    await renderApp('/app/sincronizacao')

    const card = (name: string) => within(screen.getByRole('listitem', { name }))
    await screen.findByText('Importando')
    expect(card('Trakt').getByText('Importando')).toBeInTheDocument()
    // Vale a mais nova.
    expect(card('Kitsu').getByText('A última falhou')).toBeInTheDocument()
    expect(card('MyAnimeList').getByText('Todo dia, 03:00')).toBeInTheDocument()
    expect(card('IMDb').getByText('Ainda não usado')).toBeInTheDocument()
  })

  it('lists what came of each one, with its warnings', async () => {
    server({ results: [result({ warnings: 'Um título: não encontrado' })] })
    await renderApp('/app/sincronizacao')

    const history = within(await screen.findByRole('region', { name: 'Importações' }))
    expect(await history.findByText('Imported 2 Anime.')).toHaveAttribute('lang', 'en')
    expect(history.getByText('Com avisos')).toBeInTheDocument()
    await userEvent.click(history.getByRole('button', { name: /^Detalhes: Kitsu/ }))
    expect(history.getByText('Um título: não encontrado')).toBeInTheDocument()
    // Nada da Netflix a apagar.
    expect(history.queryByRole('button', { name: 'Apagar dados recebidos' })).not.toBeInTheDocument()
    await userEvent.click(history.getByRole('tab', { name: 'Agendadas' }))
    expect(history.getByText('Nada agendado.')).toBeInTheDocument()
  })

  it('says how each import of the history ended, and tries again the failed one', async () => {
    server({
      results: [
        result({ id: 3, source: 'trakt', state: 'running', summary: '' }),
        result({ id: 2, state: 'failed', summary: 'User not found.' }),
        result({ id: 1, source: 'imdb' }),
      ],
    })
    const { history: address } = await renderApp('/app/sincronizacao')

    const history = within(await screen.findByRole('region', { name: 'Importações' }))
    expect(await history.findByText('Em andamento')).toBeInTheDocument()
    expect(history.getByText('Falhou')).toBeInTheDocument()
    expect(history.getByText('Concluída')).toBeInTheDocument()
    await userEvent.click(history.getByRole('button', { name: 'Tentar de novo: Kitsu' }))
    expect(address.location.search).toContain('service=kitsu')
  })

  it('removes a schedule after asking', async () => {
    const sent = server({ schedules: [schedule()] })
    await renderApp('/app/sincronizacao')

    await userEvent.click(await screen.findByRole('tab', { name: 'Agendadas (1)' }))
    const list = within(await screen.findByRole('region', { name: 'Agendadas' }))
    expect(list.getByText('MyAnimeList · ninguem')).toBeInTheDocument()
    expect(list.getByText(/próxima em 26 de dez.*, 03:00/)).toBeInTheDocument()
    await userEvent.click(list.getByRole('button', { name: 'Remover o agendamento de MyAnimeList · ninguem' }))
    expect(sent).toEqual([])
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }))

    await waitFor(() => expect(screen.queryByRole('region', { name: 'Agendadas' })).not.toBeInTheDocument())
    expect(sent).toEqual([['DELETE', '/imports/schedules/5/']])
  })
})

describe('imports by logging in', () => {
  beforeEach(() => vi.mocked(leaveTo).mockClear())

  it('sends the choices and goes to the service', async () => {
    const forms = recordForms()
    const sent = server()
    const dialog = await panel('simkl', 'SIMKL')

    await userEvent.selectOptions(dialog.getByLabelText('Quando'), '2days')
    await userEvent.click(await dialog.findByRole('button', { name: 'Entrar no SIMKL e importar' }))

    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('https://servico.example/oauth?state=x'))
    expect(sent).toEqual([['POST', '/imports/login/']])
    expect(forms).toEqual([{ service: 'simkl', mode: 'new', frequency: '2days', time: '03:00' }])
    // Enquanto o navegador vai, não se aperta de novo.
    expect(dialog.getByRole('button', { name: 'Indo para o SIMKL…' })).toBeDisabled()
  })

  it('says what is missing when the instance has no application', async () => {
    server({ ready: false })
    const dialog = await panel('anilist', 'AniList')

    await userEvent.click(dialog.getByRole('tab', { name: 'Entrar na conta' }))

    expect(await dialog.findByText(/ainda não tem um aplicativo registrado no AniList/)).toBeInTheDocument()
    expect(dialog.getByText('http://exemplo.local/import/anilist')).toBeInTheDocument()
    expect(dialog.getByText(/ANILIST_ID e ANILIST_SECRET/)).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: /Entrar/ })).not.toBeInTheDocument()
  })

  it.each([
    ['queued', 'Trakt: a importação entrou na fila.'],
    ['failed', 'Trakt: o login não foi concluído. Tente de novo.'],
    ['duplicate', 'Trakt: essa importação já está agendada.'],
  ])('tells how it went on the way back: %s', async (outcome, message) => {
    server()
    const { history } = await renderApp(`/app/sincronizacao?login=${outcome}&via=trakt`)

    expect(await screen.findByText(message)).toBeInTheDocument()
    await waitFor(() => expect(history.location.search).not.toContain('login'))
  })
})
