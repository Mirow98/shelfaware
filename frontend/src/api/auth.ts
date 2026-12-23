import { ensureCsrfToken } from './csrf'

// Login pelo allauth headless (cliente "browser": cookie de sessão).
// Esses endpoints são do allauth, fora do OpenAPI do Shelfaware.
const BASE = '/_allauth/browser/v1/auth'

export class LoginError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`login: HTTP ${status}`)
    this.status = status
  }
}

export async function login(username: string, password: string): Promise<void> {
  const response = await fetch(`${BASE}/login`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': await ensureCsrfToken() },
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) throw new LoginError(response.status)
}

export async function logout(): Promise<void> {
  // O allauth responde 401 a um logout bem-sucedido (sessão encerrada).
  await fetch(`${BASE}/session`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { 'X-CSRFToken': await ensureCsrfToken() },
  })
}
