import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ME, mockServer, renderApp } from '../test-app'

// Todos os nomes, números e chaves são inventados.
const KEY = '0123456789ABCDEF0123456789ABCDEF'
const STEAM_ID = '76561190000000001'

const account = (more: object = {}) => ({
  profile_name: 'Ana',
  connected_at: '2026-12-25T12:00:00-03:00',
  updated_at: '2026-12-25T12:05:00-03:00',
  problem: '',
  working: false,
  games: 4,
  in_library: 3,
  unrecognised: [],
  unrecognised_total: 0,
  wishlist: null,
  ...more,
})

type Setup = { card?: { account: object | null; scheduled_import?: boolean }; refused?: string }

function server({ card = { account: null }, refused }: Setup = {}) {
  const sent: [string, string, unknown][] = []
  let now = { scheduled_import: false, ...card }
  const calls = mockServer((path, method, _url, body) => {
    if (path.endsWith('/me/')) return [200, ME]
    const sync = path.replace('/api/shelfaware/v1/sync', '')
    if (sync === path) return [200, { results: [], media_types: [] }]
    if (method === 'GET') {
      if (sync === '/steam/') return [200, now]
      if (sync === '/review/') return [200, { titles: [], episodes: [], ignored: [] }]
      if (sync === '/imports/') return [200, { logins: [], schedules: [], results: [] }]
      return [200, { results: [] }]
    }
    sent.push([method, sync, body ? JSON.parse(body) : null])
    if (method === 'PUT') {
      if (refused) return [400, { reason: refused }]
      now = { scheduled_import: false, account: account({ updated_at: null, working: true }) }
      return [200, now]
    }
    if (method === 'DELETE' && sync === '/steam/wishlist/') return [200, now]
    if (method === 'DELETE') {
      now = { scheduled_import: false, account: null }
      return [204]
    }
    return [202, now]
  })
  return { calls, sent }
}

async function steamCard() {
  await renderApp('/app/sincronizacao?service=steam')
  const panel = within(await screen.findByRole('dialog', { name: 'Steam' }))
  // O painel abre antes de a Steam do servidor responder.
  await waitFor(() => expect(panel.queryByLabelText('Chave da Steam Web API') ?? panel.queryByText(/Conectada como/)).not.toBeNull())
  return panel
}

const wishlistTab = (card: ReturnType<typeof within>) =>
  userEvent.click(card.getByRole('tab', { name: 'Lista de desejos' }))

async function fill(card: ReturnType<typeof within>) {
  await userEvent.type(card.getByLabelText('Chave da Steam Web API'), ` ${KEY} `)
  await userEvent.type(card.getByLabelText('SteamID (64 bits)'), STEAM_ID)
  await userEvent.click(card.getByRole('button', { name: 'Conectar' }))
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('the Steam card', () => {
  it('connects with the key of the person, which is typed hidden', async () => {
    const { sent } = server()
    const card = await steamCard()
    expect(card.getByRole('link', { name: 'Crie a sua chave na Steam.' })).toHaveAttribute(
      'href',
      'https://steamcommunity.com/dev/apikey',
    )
    expect(card.getByLabelText('Chave da Steam Web API')).toHaveAttribute('type', 'password')

    await fill(card)

    expect(await card.findByText('Conectada como Ana')).toBeInTheDocument()
    expect(card.getByRole('status')).toHaveTextContent('Atualizando')
    expect(card.getByRole('button', { name: 'Atualizar agora' })).toBeDisabled()
    expect(sent).toEqual([['PUT', '/steam/', { key: KEY, steam_id: STEAM_ID }]])
    expect(card.queryByLabelText('Chave da Steam Web API')).not.toBeInTheDocument()
  })

  it.each([
    ['key', /A Steam recusou a chave/],
    ['id', /Não encontrei essa conta/],
    ['hidden', /Detalhes dos jogos/],
    ['busy', /pediu para esperar/],
    ['down', /não respondeu/],
  ])('says why it did not connect: %s', async (reason, said) => {
    server({ refused: reason })
    const card = await steamCard()

    await fill(card)

    expect(await card.findByRole('alert')).toHaveTextContent(said)
    // O que foi digitado continua ali, para corrigir.
    expect(card.getByLabelText('SteamID (64 bits)')).toHaveValue(STEAM_ID)
  })

  it('tells how it is, and what was not recognised', async () => {
    server({ card: { account: account({ unrecognised: ['Jogo Sem Par'], unrecognised_total: 3 }) } })
    const card = await steamCard()

    expect(card.getByText(/4 jogos na Steam\. 3 títulos da biblioteca estão nela\./)).toBeInTheDocument()
    expect(card.getByRole('status')).toHaveTextContent('Atualizada em')
    await userEvent.click(card.getByText('3 jogos não reconhecidos'))
    expect(card.getByText('Jogo Sem Par')).toBeVisible()
    expect(card.getByText('E mais 2.')).toBeInTheDocument()
    expect(card.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['hidden', /deixou de mostrar os jogos/],
    ['busy', /volta a tentar sozinha/],
    ['down', /volta a tentar sozinha/],
  ])('shows the problem of the last update: %s', async (problem, said) => {
    server({ card: { account: account({ problem }) } })
    const card = await steamCard()

    expect(card.getByRole('alert')).toHaveTextContent(said)
    expect(card.queryByLabelText('Chave da Steam Web API')).not.toBeInTheDocument()
  })

  it('asks for another key when the key stopped working', async () => {
    server({ card: { account: account({ problem: 'key' }) } })
    const card = await steamCard()

    expect(card.getByRole('alert')).toHaveTextContent('A chave deixou de funcionar')
    expect(card.getByLabelText('Chave da Steam Web API')).toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'Trocar a chave' })).not.toBeInTheDocument()
  })

  it('updates when asked and disconnects after confirming', async () => {
    const { sent } = server({ card: { account: account() } })
    const card = await steamCard()

    await userEvent.click(card.getByRole('button', { name: 'Atualizar agora' }))
    await userEvent.click(card.getByRole('button', { name: 'Desconectar' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Desconectar a Steam?' }))
    expect(dialog.getByText(/Os jogos, os status e as horas continuam/)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Desconectar' }))

    await waitFor(() => expect(screen.getByLabelText('Chave da Steam Web API')).toBeInTheDocument())
    expect(sent.map(([method, path]) => `${method} ${path}`)).toEqual(['POST /steam/update/', 'DELETE /steam/'])
  })

  const wishlist = (more: object = {}) => ({
    state: '',
    count: 12,
    removable: 0,
    left: [],
    left_total: 0,
    left_at: null,
    unrecognised: [],
    unrecognised_total: 0,
    ...more,
  })

  it('tells what is on the wishlist, what left and what was not recognised', async () => {
    const found = wishlist({
      left: ['Farol', 'Maré'],
      left_total: 2,
      left_at: '2026-12-25T12:00:00-03:00',
      unrecognised: [99],
      unrecognised_total: 1,
    })
    server({ card: { account: account({ wishlist: found }) } })
    const card = await steamCard()

    await wishlistTab(card)
    expect(card.getByText('12 jogos na lista.')).toBeInTheDocument()
    expect(card.getByText(/Saíram da biblioteca em .* por saírem da lista: Farol, Maré\./)).toBeInTheDocument()
    await userEvent.click(card.getByText('1 jogo não reconhecido'))
    expect(card.getByRole('link', { name: 'Jogo 99 na loja' })).toHaveAttribute(
      'href',
      'https://store.steampowered.com/app/99/',
    )
  })

  it('removes what an empty wishlist brought only after confirming', async () => {
    const { sent } = server({ card: { account: account({ wishlist: wishlist({ state: 'empty', count: 0, removable: 2 }) }) } })
    const card = await steamCard()
    await wishlistTab(card)
    expect(card.getByRole('alert')).toHaveTextContent('Nada foi removido')

    await userEvent.click(card.getByRole('button', { name: 'Remover 2 jogos que vieram dela' }))
    expect(sent).toEqual([])
    const dialog = within(await screen.findByRole('dialog', { name: 'A sua lista está mesmo vazia?' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Remover 2 jogos que vieram dela' }))

    await waitFor(() => expect(sent.map(([method, path]) => `${method} ${path}`)).toEqual(['DELETE /steam/wishlist/']))
  })

  it('says when the wishlist did not come', async () => {
    server({ card: { account: account({ wishlist: wishlist({ state: 'missing' }) }) } })
    const card = await steamCard()

    await wishlistTab(card)
    expect(card.getByRole('alert')).toHaveTextContent('A lista não veio desta vez')
  })

  it('warns that the scheduled import of Yamtrack counts the hours twice', async () => {
    server({ card: { account: account(), scheduled_import: true } })
    const card = await steamCard()

    expect(card.getByRole('alert')).toHaveTextContent('podem contar em dobro')
    expect(card.getByRole('alert')).toHaveTextContent('Remova-o em Agendadas')
  })
})

describe('on your Steam', () => {
  function library(steam: boolean) {
    return mockServer((path) => {
      if (path.endsWith('/me/')) return [200, ME]
      if (path.endsWith('/tags/')) return [200, { results: [] }]
      if (path.endsWith('/library/facets/'))
        return [200, { genres: [], platforms: [], played_on: [], steam, first_year: null, last_year: null }]
      return [200, { results: [], total: 0, library_total: 3, next_offset: null, media_types: ['game'] }]
    })
  }

  const open = async () => userEvent.click(await screen.findByRole('button', { name: /^Filtros/ }))

  it('filters the library, and the filter is in the address', async () => {
    const calls = library(true)
    const { history } = await renderApp('/app/biblioteca')
    await open()

    await userEvent.click(await screen.findByRole('button', { name: 'Na sua Steam' }))

    await waitFor(() => expect(calls.filter((call) => call.includes('/library/?')).at(-1)).toContain('steam=true'))
    expect(history.location.search).toContain('steam=true')
  })

  it('is not offered to who has nothing there', async () => {
    library(false)
    await renderApp('/app/biblioteca')
    await open()

    expect(await screen.findByRole('button', { name: 'Favoritos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Na sua Steam' })).not.toBeInTheDocument()
  })
})
