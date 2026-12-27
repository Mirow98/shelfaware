// O vídeo do YouTube que a pessoa liga à música. Nada é pedido ao YouTube antes
// do clique, como nos vídeos dos títulos (spec 0016).
import { ExternalLink, Play } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSaveVideo } from '../../app/music'
import { useNotify } from '../../app/notify'
import { HttpError } from '../../app/session'

const BUTTON = 'flex h-11 items-center gap-2 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'
const address = (video: string) => `https://www.youtube.com/watch?v=${video}`

export function TrackVideo({ mbid, title, video }: { mbid: string; title: string; video: string | null }) {
  const [editing, setEditing] = useState(false)
  if (!video || editing) return <LinkForm mbid={mbid} video={video} onClose={() => setEditing(false)} />
  // Outro vídeo, outro tocador: o que tocava para.
  return <Player key={video} video={video} title={title} onChange={() => setEditing(true)} />
}

function Player({ video, title, onChange }: { video: string; title: string; onChange: () => void }) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(false)

  return (
    <div className="flex flex-col gap-2">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1`}
          title={t('music.videoOf', { title })}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          // Sem dizer de onde vem, o YouTube recusa tocar.
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full rounded-lg bg-black"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="group grid aspect-video w-full place-items-center rounded-lg bg-black"
        >
          <span className="flex flex-col items-center gap-3 text-sm font-semibold">
            <span className="grid size-16 place-items-center rounded-full bg-control group-hover:bg-selected">
              <Play size={26} fill="currentColor" aria-hidden="true" />
            </span>
            {t('music.playVideo')}
          </span>
        </button>
      )}
      <div className="flex flex-wrap gap-2">
        <a href={address(video)} target="_blank" rel="noreferrer" className={BUTTON}>
          <ExternalLink size={16} aria-hidden="true" />
          {t('title.gallery.youtube')}
        </a>
        <button type="button" onClick={onChange} className={`${BUTTON} !bg-transparent text-soft`}>
          {t('music.changeVideo')}
        </button>
      </div>
    </div>
  )
}

function LinkForm({ mbid, video, onClose }: { mbid: string; video: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const save = useSaveVideo(mbid)
  const [url, setUrl] = useState('')
  const field = useId()
  const refused = save.error instanceof HttpError && save.error.status === 400 ? save.error.reason : undefined

  const remove = (old: string) =>
    save.mutateAsync(null).then(
      () => {
        onClose()
        notify(t('music.videoRemoved'), { label: t('common.undo'), run: () => save.mutate(address(old)) })
      },
      // A falha já é avisada por quem grava.
      () => {},
    )

  return (
    <form
      className="flex flex-col gap-2 rounded-lg bg-panel p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (url.trim()) save.mutate(url, { onSuccess: onClose })
      }}
    >
      {!video && <p className="font-semibold">{t('music.noVideo')}</p>}
      <label htmlFor={field} className="text-sm text-soft">
        {t('music.videoAddress')}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={field}
          value={url}
          onChange={(event) => {
            setUrl(event.target.value)
            save.reset()
          }}
          placeholder="https://youtu.be/…"
          autoComplete="off"
          maxLength={500}
          className="h-11 min-w-0 flex-1 basis-52 rounded-lg bg-sidebar px-3 text-[15px]"
        />
        <button
          type="submit"
          disabled={save.isPending}
          className="h-11 rounded-lg bg-ink px-4 text-sm font-bold text-sidebar"
        >
          {t('music.linkVideo')}
        </button>
      </div>
      {refused && (
        <p role="alert" className="text-[13px] text-match">
          {t(refused === 'no_video' ? 'music.notAVideo' : 'music.notYoutube')}
        </p>
      )}
      {video && (
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" onClick={() => void remove(video)} className={BUTTON}>
            {t('music.removeVideo')}
          </button>
          <button type="button" onClick={onClose} className={`${BUTTON} !bg-transparent text-soft`}>
            {t('common.cancel')}
          </button>
        </div>
      )}
    </form>
  )
}
