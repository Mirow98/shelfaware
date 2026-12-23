// Os endereços do servidor para a extensão (spec 0007). Só o segundo plano usa.
import type { components } from './api/schema'
import type { ServiceState } from './protocol'

type Schemas = components['schemas']
export type Part = Schemas['PartDoc']
export type Viewing = Schemas['PartViewing']

/** O servidor não aceita a chave: a conexão acabou. */
export class Refused extends Error {}
/** Não se falou com o servidor. */
export class Unreachable extends Error {}
/** O servidor respondeu que não. */
export class Rejected extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`${status} ${detail}`)
  }
}

const TIMEOUT = 30_000

export function server(address: string, key?: string) {
  async function call<T>(method: string, path: string, body?: object): Promise<T> {
    let answer: Response
    try {
      answer = await fetch(`${address}/api/shelfaware/v1/sync/${path}`, {
        method,
        // Nunca os cookies de quem está logado: só a chave.
        credentials: 'omit',
        // A chave não segue para onde o endereço mandar.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT),
        headers: {
          ...(body && { 'Content-Type': 'application/json' }),
          ...(key && { Authorization: `Bearer ${key}` }),
        },
        body: body && JSON.stringify(body),
      })
    } catch {
      throw new Unreachable()
    }
    if (answer.status === 401) throw new Refused()
    if (!answer.ok) {
      const said = await answer.json().catch(() => ({}))
      throw new Rejected(answer.status, String((said as { detail?: unknown }).detail ?? ''))
    }
    return (answer.status === 204 ? undefined : await answer.json()) as T
  }

  const service = (id: string) => `services/${encodeURIComponent(id)}/`

  return {
    pair: (code: string, name: string) => call<Schemas['Key']>('POST', 'pair/', { code, name }),
    disconnect: () => call<void>('DELETE', 'pair/'),
    stoppedAt: async (id: string, profile: string) =>
      (await call<Schemas['Stopped']>('GET', `${service(id)}?profile=${encodeURIComponent(profile)}`)).last_viewing_at,
    report: (id: string, profile: string, state: ServiceState) => call<void>('PUT', service(id), { profile, state }),
    sendPart: (part: Part) => call<Schemas['Received']>('POST', 'viewings/batch/', part),
  }
}

export type Server = ReturnType<typeof server>
