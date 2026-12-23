// A conversa com a extensão do Firefox (spec 0008). A ponte dela só roda na
// instância conectada. Os tipos repetem extension/src/protocol.ts.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

const FROM_PAGE = 'shelfaware-page'
const FROM_EXTENSION = 'shelfaware-extension'
const PROTOCOL = 1
// Quem ouviu o pedido responde logo; o silêncio é uma ponte que ficou para trás.
const ANSWER_WITHIN = 3_000

export type ExtensionState = {
  connected: boolean
  running: boolean
  version: string
  services: {
    id: string
    name: string
    state: string
    lastSyncAt: string | null
    on: boolean
    profile: string | null
  }[]
}

type Said =
  | ({ type: 'state' } & ExtensionState)
  | { type: 'progress'; service: string; read: number }
  | { type: 'needs-login'; service: string }
  | { type: 'done'; ok: boolean }

type Request =
  | { type: 'hello' }
  | { type: 'pair'; code: string }
  | { type: 'sync' }
  | { type: 'cancel' }
  | { type: 'open-login'; service: string }

// Sem crypto.randomUUID: uma instância sem HTTPS não o tem.
let asked = 0
function say(request: Request) {
  asked += 1
  window.postMessage({ source: FROM_PAGE, protocol: PROTOCOL, id: String(asked), ...request }, window.location.origin)
}

export function useExtension() {
  const client = useQueryClient()
  // Vazio enquanto a extensão não se apresenta: sem ela, fica assim.
  const [state, setState] = useState<ExtensionState | null>(null)
  const [progress, setProgress] = useState<{ service: string; read: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [silent, setSilent] = useState(false)
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    function heard(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin) return
      const said = event.data as Said & { source?: string; protocol?: number }
      if (said?.source !== FROM_EXTENSION || said.protocol !== PROTOCOL) return
      clearTimeout(waiting.current)
      setSilent(false)
      if (said.type === 'state') {
        setState(said)
        if (!said.running) setProgress(null)
        return
      }
      if (said.type === 'progress') setProgress(said)
      if (said.type === 'done') setFailed(!said.ok)
      // O que chegou ao servidor aparece na tela.
      void client.invalidateQueries({ queryKey: ['sync'] })
    }
    window.addEventListener('message', heard)
    say({ type: 'hello' })
    return () => {
      window.removeEventListener('message', heard)
      clearTimeout(waiting.current)
    }
  }, [client])

  return {
    state,
    progress,
    failed,
    silent,
    pair: useCallback((code: string) => say({ type: 'pair', code }), []),
    sync: useCallback(() => {
      setFailed(false)
      clearTimeout(waiting.current)
      waiting.current = setTimeout(() => setSilent(true), ANSWER_WITHIN)
      say({ type: 'sync' })
    }, []),
    cancel: useCallback(() => say({ type: 'cancel' }), []),
    openLogin: useCallback((service: string) => say({ type: 'open-login', service }), []),
  }
}
