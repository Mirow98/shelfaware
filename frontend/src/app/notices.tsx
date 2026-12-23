// Avisos curtos sobre o resultado de uma ação, também lidos pelo leitor de tela.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { NotifyContext } from './notify'

const TIME = 6000

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ message: string; at: number } | null>(null)
  const notify = useCallback((message: string) => setNotice({ message, at: Date.now() }), [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), TIME)
    return () => clearTimeout(timer)
  }, [notice])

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
          <p className="max-w-md rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-sidebar shadow-2xl">
            {notice.message}
          </p>
        )}
      </div>
    </NotifyContext.Provider>
  )
}
