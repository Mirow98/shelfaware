import createClient, { type Middleware } from 'openapi-fetch'
import type { paths } from './schema'
import { ensureCsrfToken } from './csrf'

// Cliente tipado da API do Shelfaware. Os tipos vêm de src/api/schema.d.ts,
// gerado do OpenAPI do backend por `npm run gen:api`.
const csrf: Middleware = {
  async onRequest({ request }) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      request.headers.set('X-CSRFToken', await ensureCsrfToken())
    }
    return request
  },
}

// Base configurável: hoje a mesma origem; numa casca desktop, a URL do servidor.
export const api = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? window.location.origin,
  credentials: 'same-origin',
  // Resolve o fetch a cada chamada (e não na criação do cliente), para que
  // testes possam substituí-lo.
  fetch: (request) => globalThis.fetch(request),
})
api.use(csrf)
