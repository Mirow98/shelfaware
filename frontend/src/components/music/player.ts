// O tempo do vídeo do YouTube, sem script dele na nossa página: o quadro conta por
// mensagens, depois que se pergunta. Isso não está na documentação do YouTube. Se
// ele se calar, `time` fica em `null` e a letra é só texto. `refused` diz que o
// vídeo não vai tocar.
const ORIGIN = 'https://www.youtube-nocookie.com'
/** Enquanto carrega, o quadro não ouve: pergunta-se até ele responder. */
const ASK_EVERY = 250
const ASK_TIMES = 80

export const embed = (video: string) =>
  `${ORIGIN}/embed/${video}?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`

export type Player = ReturnType<typeof createPlayer>

/** O que o quadro diz: o ponto em que está, em milissegundos, ou que não vai tocar. */
function heard(data: unknown): { time?: number; failed?: boolean } {
  if (typeof data !== 'string') return {}
  try {
    const message = JSON.parse(data)
    // Quem publicou o vídeo pode não deixar tocá-lo fora do YouTube.
    if (message?.event === 'onError') return { failed: true }
    const seconds: unknown = message?.info?.currentTime
    return typeof seconds === 'number' && Number.isFinite(seconds) ? { time: seconds * 1000 } : {}
  } catch {
    return {}
  }
}

export function createPlayer() {
  let frame: HTMLIFrameElement | null = null
  let time: number | null = null
  let refused = false
  let asking: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()

  const send = (message: object) => frame?.contentWindow?.postMessage(JSON.stringify(message), ORIGIN)
  const set = (next: number | null, failed = refused) => {
    if (next === time && failed === refused) return
    time = next
    refused = failed
    listeners.forEach((listener) => listener())
  }
  const hear = (event: MessageEvent) => {
    if (event.origin !== ORIGIN || event.source !== frame?.contentWindow) return
    clearInterval(asking)
    const { time: now, failed } = heard(event.data)
    if (failed) return set(null, true)
    // Antes de começar ele já diz zero: ainda não há o que acompanhar.
    if (now !== undefined && (now > 0 || time !== null)) set(now)
  }
  const detach = () => {
    clearInterval(asking)
    window.removeEventListener('message', hear)
    frame = null
    set(null, false)
  }

  return {
    /** Em milissegundos; `null` sem vídeo tocando, ou se ele não diz. */
    time: () => time,
    refused: () => refused,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Serve de `ref` do quadro. */
    attach(next: HTMLIFrameElement | null) {
      if (!next) return
      frame = next
      window.addEventListener('message', hear)
      let left = ASK_TIMES
      asking = setInterval(() => {
        if (left-- === 0) return clearInterval(asking)
        send({ event: 'listening', id: 1, channel: 'widget' })
      }, ASK_EVERY)
      return detach
    },
    seek(to: number) {
      const at = Math.max(0, to)
      send({ event: 'command', func: 'seekTo', args: [at / 1000, true], id: 1, channel: 'widget' })
      send({ event: 'command', func: 'playVideo', args: [], id: 1, channel: 'widget' })
      // A linha tocada acende já, sem esperar o quadro responder.
      set(at)
    },
  }
}
