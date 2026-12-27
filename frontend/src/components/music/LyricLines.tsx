// As linhas da letra numa caixa que rola sozinha, acompanhando o vídeo.
import { LocateFixed } from 'lucide-react'
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Lyrics } from '../../app/music'
import { useMediaQuery } from '../../app/useMediaQuery'
import type { Player } from './player'

const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']
export const LYRICS_BOX = 'relative h-60 overflow-y-auto overscroll-contain rounded-lg bg-panel px-4 py-3 text-lg leading-7 md:h-75 md:px-5'

type Props = { lines: Lyrics['lines']; shift: number; player: Player }

/** A última linha que já começou; -1 antes da primeira. */
function lineAt(lines: Lyrics['lines'], time: number | null, shift: number): number {
  if (time === null) return -1
  return lines.reduce((found, line, at) => (line.at !== null && line.at + shift <= time ? at : found), -1)
}

export function LyricLines({ lines, shift, player }: Props) {
  const { t } = useTranslation()
  const playing = useSyncExternalStore(player.subscribe, () => player.time() !== null)
  // Só redesenha quando a linha muda, não a cada aviso do vídeo.
  const current = useSyncExternalStore(player.subscribe, () => lineAt(lines, player.time(), shift))
  const [following, setFollowing] = useState(true)
  // Outro vídeo, ou o mesmo tocado de novo, volta a ser acompanhado.
  const [played, setPlayed] = useState(playing)
  if (played !== playing) {
    setPlayed(playing)
    setFollowing(true)
  }
  const still = useMediaQuery('(prefers-reduced-motion: reduce)')
  const box = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLLIElement>(null)

  useLayoutEffect(() => {
    if (!following || !box.current || !line.current) return
    const { offsetTop, offsetHeight } = line.current
    // Só a caixa rola: `scrollIntoView` levaria a página junto.
    box.current.scrollTo?.({
      top: offsetTop - (box.current.clientHeight - offsetHeight) / 2,
      behavior: still ? 'auto' : 'smooth',
    })
  }, [current, following, still])

  const leave = () => playing && setFollowing(false)
  const onKeyDown = (event: KeyboardEvent) => SCROLL_KEYS.includes(event.key) && leave()

  return (
    <div className="relative">
      <div
        ref={box}
        role="group"
        aria-label={t('music.lyricLines')}
        // Rola pelo teclado mesmo quando as linhas são só texto.
        tabIndex={0}
        onWheel={leave}
        onTouchMove={leave}
        onKeyDown={onKeyDown}
        // Na barra de rolagem, e não numa linha.
        onPointerDown={(event) => event.target === event.currentTarget && leave()}
        className={LYRICS_BOX}
      >
        <ol>
          {lines.map(({ at, text }, index) => {
            const on = index === current
            const tone = !playing || on ? 'text-ink' : 'text-quiet'
            return (
              <li key={index} ref={on ? line : undefined} aria-current={on || undefined} className={on ? 'font-bold' : ''}>
                {playing && at !== null ? (
                  <button
                    type="button"
                    title={t('music.goToLine')}
                    onClick={() => {
                      setFollowing(true)
                      player.seek(at + shift)
                    }}
                    // Pelo teclado, a linha focada é que tem de ficar à vista.
                    onFocus={(event) => event.target.matches(':focus-visible') && leave()}
                    className={`-mx-2 block w-[calc(100%+1rem)] rounded px-2 py-1 text-left break-words hover:text-ink ${tone}`}
                  >
                    {text || '♪'}
                  </button>
                ) : (
                  <p className={`min-h-9 py-1 break-words ${tone}`}>{text || (at !== null && '♪')}</p>
                )}
              </li>
            )
          })}
        </ol>
      </div>
      {playing && !following && current >= 0 && (
        <button
          type="button"
          onClick={() => setFollowing(true)}
          className="absolute bottom-3 left-1/2 flex h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold whitespace-nowrap text-sidebar shadow-xl"
        >
          <LocateFixed size={16} aria-hidden="true" />
          {t('music.backToLine')}
        </button>
      )}
    </div>
  )
}
