// O álbum na página dele: quanto se ouviu, a média, e o atalho para marcar as
// músicas de uma vez. Nada se diz do próprio álbum além do coração.
import { Bookmark, Check, Heart, Star } from 'lucide-react'
import { useContext, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAlbumAction, type AlbumPage } from '../../app/music'
import { MeContext } from '../../app/session'
import { formatScore } from '../title'
import { WhenDialog } from '../title/WhenDialog'
import { Chip } from '../ui/chip'

const WIDE = 'flex min-h-12 w-full items-center gap-3 rounded-lg px-4 font-semibold aria-disabled:opacity-60'

export function AlbumBox({ album }: { album: AlbumPage }) {
  const { t, i18n } = useTranslation()
  const action = useAlbumAction(album)
  const time = useContext(MeContext)?.track_time ?? true
  const [asking, setAsking] = useState(false)
  const [missing, setMissing] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const { heard, scored, tracks } = album
  const total = tracks.length
  const left = total - heard

  return (
    <>
      {total > 0 && (
        <div className="flex flex-col gap-3 rounded-lg bg-white/5 p-4">
          <p className="font-semibold">{t('music.heardOfTotal', { heard, count: total })}</p>
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-music" style={{ width: `${(heard / total) * 100}%` }} />
          </div>
          {album.score === null ? (
            <p className="text-sm text-soft">{t('music.noAverage')}</p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-soft">
              <Star size={18} aria-hidden="true" fill="currentColor" className="text-ink" />
              <span className="text-xl font-bold text-ink tabular-nums">{formatScore(album.score, i18n.language)}</span>
              {t('music.average', { count: scored })}
            </p>
          )}
        </div>
      )}

      {total > 0 && (
        <>
          <button
            ref={opener}
            type="button"
            aria-disabled={action.isPending}
            onClick={() => {
              if (action.isPending) return
              setMissing(false)
              setAsking(true)
            }}
            className={`${WIDE} justify-center bg-ink font-bold text-sidebar`}
          >
            <Check size={19} aria-hidden="true" />
            {t('music.heardAlbum')}
          </button>
          <button
            type="button"
            aria-disabled={action.isPending}
            onClick={() => !action.isPending && action.mutate({ kind: 'want' })}
            className={`${WIDE} bg-white/10 hover:bg-white/15`}
          >
            <Bookmark size={18} aria-hidden="true" />
            {t('music.wantAll')}
          </button>
        </>
      )}
      <button
        type="button"
        aria-pressed={album.favorite}
        onClick={() => action.mutate({ kind: 'change', change: { favorite: !album.favorite } })}
        className={`${WIDE} bg-white/10 hover:bg-white/15`}
      >
        <Heart size={18} aria-hidden="true" fill={album.favorite ? 'currentColor' : 'none'} />
        {t('music.heartAlbum')}
      </button>

      {asking && (
        <WhenDialog
          heading={album.title}
          question={t('music.askHeard')}
          time={time}
          onConfirm={(date) => action.mutate({ kind: 'hear', date, missing })}
          onClose={() => setAsking(false)}
          returnTo={opener}
        >
          {heard > 0 && left > 0 && (
            <div role="group" aria-label={t('music.whichSongs')} className="flex flex-wrap items-center gap-2">
              <p className="w-full text-sm text-quiet">{t('music.whichSongs')}</p>
              <Chip on={!missing} onClick={() => setMissing(false)}>
                {t('music.allSongs', { count: total })}
              </Chip>
              <Chip on={missing} onClick={() => setMissing(true)}>
                {t('music.missingSongs', { count: left })}
              </Chip>
            </div>
          )}
        </WhenDialog>
      )}
    </>
  )
}
