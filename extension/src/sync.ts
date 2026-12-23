// Um serviço, do histórico às partes que o servidor recebe.
import { Unreachable, type Part, type Server } from './api'
import type { Service } from './services/types'

export const PART_SIZE = 200
/** Esperas antes de mandar de novo uma parte: repetir não duplica nada. */
const RETRIES = [1_000, 3_000]

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

async function send(api: Server, part: Part, wait: typeof sleep) {
  for (const delay of RETRIES) {
    try {
      return await api.sendPart(part)
    } catch (error) {
      if (!(error instanceof Unreachable)) throw error
      await wait(delay)
    }
  }
  return api.sendPart(part)
}

type Options = { profile: string; progress: (sent: number, total: number) => void; wait?: typeof sleep }

export async function syncService(api: Server, service: Service, { profile, progress, wait = sleep }: Options) {
  const since = await api.stoppedAt(service.id, profile)
  const { language, viewings } = await service.history(since)
  const sync_id = crypto.randomUUID()
  // Mesmo sem nada, uma última parte vazia diz que a sincronização terminou.
  for (let at = 0; at === 0 || at < viewings.length; at += PART_SIZE) {
    const sent = Math.min(at + PART_SIZE, viewings.length)
    const part: Part = {
      format: 1,
      sync_id,
      service: service.id,
      profile,
      language,
      last: sent === viewings.length,
      viewings: viewings.slice(at, sent),
    }
    await send(api, part, wait)
    progress(sent, viewings.length)
  }
}
