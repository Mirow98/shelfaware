// Vídeos e imagens de um jogo. O YouTube só é contatado quando a pessoa abre um
// vídeo: até lá o quadro mostra uma imagem do próprio jogo.
import { ChevronLeft, ChevronRight, ExternalLink, Play } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TitleInfo } from '../../app/titleData'
import { DialogPanel, DialogRoot } from '../ui/dialog'

type Pictures = NonNullable<TitleInfo['gallery']>

const TILE = 'relative block aspect-video w-full overflow-hidden rounded-lg bg-panel hover:brightness-110'
const ARROW = 'grid size-11 flex-none place-items-center rounded-full bg-control hover:bg-selected'

export function Gallery({ gallery, name }: { gallery: Pictures; name: string }) {
  const { t } = useTranslation()
  const { videos, pictures } = gallery
  // Vídeos primeiro, depois as imagens, numa fila só.
  const [at, setAt] = useState<number | null>(null)
  const count = videos.length + pictures.length
  const move = (by: number) => at !== null && setAt((at + by + count) % count)
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') move(-1)
    if (event.key === 'ArrowRight') move(1)
  }

  return (
    <div className="flex flex-col gap-7">
      {videos.length > 0 && (
        <section aria-labelledby="videos" className="flex flex-col gap-3">
          <h2 id="videos" className="text-lg font-bold">
            {t('title.gallery.videos')}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
            {videos.map((video, index) => (
              <li key={video.youtube_id}>
                <button type="button" aria-label={t('title.gallery.play', { name: video.name || name })} onClick={() => setAt(index)} className={TILE}>
                  {pictures.length > 0 && <Thumb src={pictures[index % pictures.length].small} className="opacity-50" />}
                  <span className="absolute inset-0 grid place-items-center">
                    <span className="grid size-14 place-items-center rounded-full bg-black/75">
                      <Play size={24} aria-hidden="true" fill="currentColor" />
                    </span>
                  </span>
                  <span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/85 px-3 pt-6 pb-2 text-left text-sm font-semibold">
                    {video.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pictures.length > 0 && (
        <section aria-labelledby="pictures" className="flex flex-col gap-3">
          <h2 id="pictures" className="text-lg font-bold">
            {t('title.gallery.pictures')}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 md:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
            {pictures.map((picture, index) => (
              <li key={picture.large}>
                <button
                  type="button"
                  aria-label={t('title.gallery.picture', { n: index + 1, total: pictures.length })}
                  onClick={() => setAt(videos.length + index)}
                  className={TILE}
                >
                  <Thumb src={picture.small} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* O painel fica em outro lugar da página, mas suas teclas passam por aqui. */}
      <div onKeyDown={keys}>
        <DialogRoot open={at !== null} onOpenChange={(open) => !open && setAt(null)}>
          {at !== null && <Viewer gallery={gallery} name={name} at={at} onMove={move} />}
        </DialogRoot>
      </div>
    </div>
  )
}

function Thumb({ src, className = '' }: { src: string; className?: string }) {
  return <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={`size-full object-cover ${className}`} />
}

function Viewer({ gallery, name, at, onMove }: { gallery: Pictures; name: string; at: number; onMove: (by: number) => void }) {
  const { t } = useTranslation()
  const { videos, pictures } = gallery
  const video = videos[at]
  const picture = pictures[at - videos.length]
  const count = videos.length + pictures.length
  const text = video
    ? video.name || t('title.gallery.videos')
    : t('title.gallery.picture', { n: at - videos.length + 1, total: pictures.length })

  return (
    <DialogPanel title={name} description={text} closeLabel={t('common.close')} huge>
      <div className="flex flex-col gap-3">
        {video ? (
          <iframe
            key={video.youtube_id}
            src={`https://www.youtube-nocookie.com/embed/${video.youtube_id}?autoplay=1`}
            title={text}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            // Sem dizer de onde vem, o YouTube recusa tocar.
            referrerPolicy="strict-origin-when-cross-origin"
            className="aspect-video max-h-[68dvh] w-full rounded-lg bg-black"
          />
        ) : (
          <img
            key={picture.large}
            src={picture.large}
            alt={text}
            referrerPolicy="no-referrer"
            className="aspect-video max-h-[68dvh] w-full rounded-lg bg-black object-contain"
          />
        )}
        <div className="flex items-center justify-center gap-4">
          {count > 1 && (
            <button type="button" aria-label={t('slide.previous')} onClick={() => onMove(-1)} className={ARROW}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
          )}
          {video && (
            <a
              href={`https://www.youtube.com/watch?v=${video.youtube_id}`}
              target="_blank"
              rel="noreferrer"
              className="flex h-11 items-center gap-2 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected"
            >
              <ExternalLink size={16} aria-hidden="true" />
              {t('title.gallery.youtube')}
            </a>
          )}
          {count > 1 && (
            <button type="button" aria-label={t('slide.next')} onClick={() => onMove(1)} className={ARROW}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </DialogPanel>
  )
}
