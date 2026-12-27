// Avisos curtos sobre o resultado de uma ação, também lidos pelo leitor de tela.
import { X } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NotifyContext, type NoticeAction, type Notify } from './notify'

const TIME = 6000
/** Com botão o aviso fica mais, para dar tempo de usá-lo. */
const TIME_WITH_ACTION = 10000

type Notice = { message: string; action?: NoticeAction; other?: NoticeAction; at: number }

export function NoticeProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [notice, setNotice] = useState<Notice | null>(null)
  // Com o ponteiro ou o foco em cima, o aviso não some.
  const [held, setHeld] = useState(false)
  const notify = useCallback<Notify>((message, action, other) => {
    setHeld(false)
    setNotice({ message, action, other, at: Date.now() })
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
        // No celular, um painel sobe de baixo: o aviso vai para o alto e deixa os botões dele livres.
        className="pointer-events-none fixed inset-x-3 bottom-20 z-60 flex justify-center md:bottom-6 max-md:[body:has([data-panel])_&]:top-3 max-md:[body:has([data-panel])_&]:bottom-auto"
      >
        {notice && (
          <div
            key={notice.at}
            data-notice
            // Um toque não "sai" de cima como o ponteiro: só o mouse segura o aviso.
            onPointerEnter={(event) => event.pointerType === 'mouse' && setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            // Com dois botões e sem largura, eles descem para baixo do texto.
            className={`pointer-events-auto flex items-center gap-2 rounded-xl bg-ink py-1.5 pr-1.5 pl-4 text-sm font-semibold text-sidebar shadow-2xl ${notice.other ? 'max-w-xl max-md:flex-wrap max-md:justify-end' : 'max-w-md'}`}
          >
            <p className={`py-1.5 ${notice.other ? 'max-md:basis-full' : ''}`}>{notice.message}</p>
            {notice.other && (
              <button
                type="button"
                onClick={() => {
                  setNotice(null)
                  notice.other?.run()
                }}
                className="h-11 flex-none rounded-lg px-3 hover:bg-sidebar/10"
              >
                {notice.other.label}
              </button>
            )}
            {notice.action && (
              <button
                type="button"
                onClick={act}
                aria-keyshortcuts="Control+Z"
                className="h-11 flex-none rounded-lg bg-sidebar px-4 text-ink"
              >
                {notice.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label={t('common.dismiss')}
              onClick={() => setNotice(null)}
              className="grid size-11 flex-none place-items-center rounded-lg hover:bg-sidebar/10"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </NotifyContext.Provider>
  )
}
