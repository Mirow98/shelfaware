// O Django exige o token CSRF (cookie csrftoken) em toda escrita feita com
// cookie de sessão. O endpoint /api/shelfaware/v1/csrf/ garante o cookie.
export function readCsrfToken(): string | undefined {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith('csrftoken='))
    ?.split('=')[1]
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = readCsrfToken()
  if (existing) return existing
  await fetch('/api/shelfaware/v1/csrf/', { credentials: 'same-origin' })
  const token = readCsrfToken()
  if (!token) throw new Error('CSRF cookie not set')
  return token
}
