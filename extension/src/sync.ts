// Um serviço, do histórico às partes que o servidor recebe.
import { Rejected, Unreachable, type Server, type Viewing } from './api'
import type { Service, Session } from './services/types'

export const PART_SIZE = 200
/** Esperas antes de pedir de novo ao Shelfaware: repetir não duplica nada. */
const RETRIES = [1_000, 3_000]

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

// Um 500 pode ser passageiro, como o banco ocupado com outra importação.
const passing = (error: unknown) => error instanceof Unreachable || (error instanceof Rejected && error.status >= 500)

export async function retrying<T>(call: () => Promise<T>, wait: typeof sleep) {
  for (const delay of RETRIES) {
    try {
      return await call()
    } catch (error) {
      if (!passing(error)) throw error
      await wait(delay)
    }
  }
  return call()
}

type Options = {
  session: Session
  /** Onde o servidor disse que parou. */
  since: string | null
  signal: AbortSignal
  /** Quantos itens do histórico já foram lidos. */
  progress: (read: number) => void
  wait?: typeof sleep
}

export async function syncService(api: Server, service: Service, options: Options) {
  const { session, since, signal, progress, wait = sleep } = options
  const sync_id = crypto.randomUUID()
  const waiting: Viewing[] = []
  let read = 0
  async function part(viewings: Viewing[], last: boolean) {
    const { profile, language } = session
    const answer = await retrying(
      () => api.sendPart({ format: 1, sync_id, service: service.id, profile, language, last, viewings }),
      wait,
    )
    // Um Shelfaware anterior recusa todo registro com um campo que não conhece.
    const numbered = viewings.flatMap((one, at) => (one.season_size || one.air_date ? [at] : []))
    if (numbered.length && numbered.every((at) => answer.refused.includes(at))) {
      throw new Rejected(422, 'unsupported_format')
    }
  }

  for await (const viewings of service.history(session, { since, signal })) {
    signal.throwIfAborted()
    waiting.push(...viewings)
    read += viewings.length
    progress(read)
    while (waiting.length >= PART_SIZE) await part(waiting.splice(0, PART_SIZE), false)
  }
  signal.throwIfAborted()
  if (waiting.length) await part(waiting, false)
  // Só depois de tudo aceito se diz que terminou, o que move o ponto de parada.
  await part([], true)
}
