// Uma fileira que rola de lado, com os botões de anterior e próxima.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

const BUTTON =
  'grid size-9 place-items-center rounded-lg bg-panel hover:bg-control aria-disabled:cursor-default aria-disabled:opacity-40'

export function SlideRow({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const { t } = useTranslation()
  const row = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ start: true, end: true })

  const measure = useCallback(() => {
    const node = row.current!
    const start = node.scrollLeft <= 1
    const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1
    setAt((before) => (before.start === start && before.end === end ? before : { start, end }))
  }, [])

  useEffect(() => {
    const node = row.current!
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    // O que está dentro também muda: um card sai quando é respondido.
    if (node.firstElementChild) observer.observe(node.firstElementChild)
    measure()
    return () => observer.disconnect()
  }, [measure])

  // Começa com o item marcado à vista. Pela fileira: `scrollIntoView` moveria a página.
  useEffect(() => {
    const node = row.current!
    const start = node.querySelector<HTMLElement>('[data-start]')
    if (start) node.scrollLeft = start.offsetLeft - (node.clientWidth - start.offsetWidth) / 2
  }, [])

  const move = (by: 1 | -1) => row.current!.scrollBy?.({ left: by * row.current!.clientWidth * 0.8, behavior: 'smooth' })
  const slides = !at.start || !at.end

  return (
    <>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">{heading}</div>
        {/* No toque o dedo já basta. */}
        {slides && (
          <div className="flex flex-none gap-1 [@media(hover:none)]:hidden">
            <button type="button" aria-label={t('slide.previous')} aria-disabled={at.start} onClick={() => move(-1)} className={BUTTON}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" aria-label={t('slide.next')} aria-disabled={at.end} onClick={() => move(1)} className={BUTTON}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div ref={row} onScroll={measure} className="relative overflow-x-auto overscroll-x-contain">
        {children}
      </div>
    </>
  )
}
