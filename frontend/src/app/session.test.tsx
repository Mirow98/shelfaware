import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ME, mockServer, renderApp } from '../test-app'
import { SessionExpired } from './session'

const ME_URL = '/api/shelfaware/v1/me/'
const LOGIN_URL = '/_allauth/browser/v1/auth/login'

function server({ password = 'certa', loggedIn = false } = {}) {
  const state = { loggedIn }
  let attempt = ''
  const calls = mockServer((path) => {
    if (path === ME_URL) return state.loggedIn ? [200, ME] : [403]
    if (path === LOGIN_URL) {
      state.loggedIn = attempt === password
      return state.loggedIn ? [200] : [400]
    }
    return [200, { results: [], media_types: [] }]
  })
  return { state, calls, willTry: (value: string) => (attempt = value) }
}

async function logIn(fake: ReturnType<typeof server>, password: string) {
  const user = userEvent.setup()
  fake.willTry(password)
  await user.type(await screen.findByLabelText('Usuário'), 'ana')
  await user.type(screen.getByLabelText('Senha'), password)
  await user.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('session', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks for login at the requested address and stays there', async () => {
    const fake = server()
    const { history } = await renderApp('/app/')
    await logIn(fake, 'certa')
    expect(await screen.findByRole('heading', { name: 'Início' })).toBeInTheDocument()
    expect(history.location.pathname).toBe('/app/')
  })

  it('explains a wrong password and keeps the username', async () => {
    const fake = server()
    await renderApp('/app/')
    await logIn(fake, 'errada')
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuário ou senha incorretos.')
    expect(screen.getByLabelText('Usuário')).toHaveValue('ana')
  })

  it('goes back to login when the session expires, and drops personal data', async () => {
    server({ loggedIn: true })
    const { client } = await renderApp('/app/')
    await screen.findByRole('heading', { name: 'Início' })
    client.setQueryData(['library', 'x'], 'secret')
    await client
      .fetchQuery({ queryKey: ['any'], queryFn: () => Promise.reject(new SessionExpired()) })
      .catch(() => {})
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    await waitFor(() => expect(client.getQueryData(['library', 'x'])).toBeUndefined())
  })
})
