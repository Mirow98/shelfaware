// Avisos curtos sobre o resultado de uma ação, também lidos pelo leitor de tela.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { NotifyContext, type NoticeAction } from './notify'

const TIME = 6000
/** Com botão o aviso fica mais, para dar tempo de usá-lo. */
const TIME_WITH_ACTION = 10000

type Notice = { message: string; action?: NoticeAction; at: number }

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null)
  // Com o ponteiro ou o foco em cima, o aviso não some.
  const [held, setHeld] = useState(false)
  const notify = useCallback((message: string, action?: NoticeAction) => {
    setHeld(false)
    setNotice({ message, action, at: Date.now() })
  }, [])

  useEffect(() => {
    if (!notice || held) return
    const timer = setTimeout(() => setNotice(null), notice.action ? TIME_WITH_ACTION : TIME)
    return () => clearTimeout(timer)
  }, [notice, held])

  const act = useCallback(() => {
    setNotice(null)
    notice?.action?.run()
  }, [notice])

  // O aviso fica no fim da página: pelo teclado, Ctrl+Z faz o mesmo que o botão.
  useEffect(() => {
    if (!notice?.action) return
    const onKey = (event: KeyboardEvent) => {
      const writing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
      if (writing || event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey) return
      event.preventDefault()
      act()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [notice, act])

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      {/* A região existe sempre: o que entra nela depois é anunciado. Com
          aria-live, um painel aberto não a esconde do leitor de tela. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 bottom-20 z-60 flex justify-center md:bottom-6"
      >
        {notice && (
          <div
            key={notice.at}
            data-notice
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-ink py-1.5 pr-1.5 pl-4 text-sm font-semibold text-sidebar shadow-2xl"
          >
            <p className="py-1.5">{notice.message}</p>
            {notice.action && (
              <button
                type="button"
                onClick={act}
                aria-keyshortcuts="Control+Z"
                className="h-10 flex-none rounded-lg bg-sidebar px-4 text-ink"
              >
                {notice.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </NotifyContext.Provider>
  )
}
