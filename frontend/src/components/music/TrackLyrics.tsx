// A letra da música: a do LRCLIB, ou a que a pessoa escreveu, que só ela vê.
// Com os tempos de cada linha, acompanha o vídeo.
import { Minus, PenLine, Plus } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLyrics, useSaveLyrics, useShiftLyrics, type Lyrics, type TrackPage } from '../../app/music'
import { useNotify } from '../../app/notify'
import { useDelayed } from '../../app/useDelayed'
import { LYRICS_BOX, LyricLines } from './LyricLines'
import type { Player } from './player'

const BUTTON = 'flex h-11 items-center gap-2 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

/** De quanto em quanto a letra anda, e até onde o servidor aceita. */
const STEP = 500
const MOST = 600_000

export function TrackLyrics({ track, player }: { track: TrackPage; player: Player }) {
  const { mbid } = track
  const { t } = useTranslation()
  const query = useLyrics(mbid)
  const [editing, setEditing] = useState(false)
  const slow = useDelayed(!query.data && !query.isError)
  const lyrics = query.data
  const written = lyrics?.state === 'found'
  const timed = written && lyrics.lines.length > 0

  return (
    <section aria-label={t('music.lyrics')} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3">
        <h2 className="mr-auto text-lg font-bold">{t('music.lyrics')}</h2>
        {!editing && timed && track.video && <Shift track={track} />}
        {!editing && (lyrics || query.isError) && (
          <button type="button" onClick={() => setEditing(true)} className={`${BUTTON} !bg-transparent`}>
            <PenLine size={16} aria-hidden="true" />
            {/* No celular, ao lado do ajuste só cabe o lápis. */}
            <span className={timed && track.video ? 'max-md:sr-only' : ''}>{t(written ? 'music.editLyrics' : 'music.pasteLyrics')}</span>
          </button>
        )}
      </div>

      {editing ? (
        <Editor mbid={mbid} lyrics={lyrics} onClose={() => setEditing(false)} />
      ) : lyrics ? (
        written ? (
          // Texto puro: o que vier de fora nunca é lido como HTML.
          timed ? (
            <LyricLines lines={lyrics.lines} shift={track.lyrics_shift} player={player} />
          ) : (
            <div role="group" aria-label={t('music.lyricLines')} tabIndex={0} className={LYRICS_BOX}>
              <p className="leading-9 break-words whitespace-pre-line">{lyrics.text}</p>
            </div>
          )
        ) : (
          <p className="text-quiet">{t(lyrics.state === 'instrumental' ? 'music.instrumental' : 'music.noLyrics')}</p>
        )
      ) : query.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t('music.lyricsFailed')}</p>
          <button type="button" onClick={() => void query.refetch()} className={BUTTON}>
            {t('common.retry')}
          </button>
        </div>
      ) : (
        <p role="status" className="text-quiet">
          {slow && t('common.loading')}
        </p>
      )}

      {!editing && written && (
        <p className="text-[13px] text-quiet">{t(lyrics.own ? 'music.ownLyrics' : 'music.lyricsSource')}</p>
      )}
    </section>
  )
}

/** A letra foi marcada numa gravação; o vídeo pode começar antes ou depois dela. */
function Shift({ track }: { track: TrackPage }) {
  const { t, i18n } = useTranslation()
  const save = useShiftLyrics(track.mbid)
  const shift = track.lyrics_shift
  const seconds = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(shift / 1000)
  const move = (by: number) => Math.abs(shift + by) <= MOST && save.mutate(shift + by)
  const button = 'grid size-11 place-items-center rounded-full hover:bg-control'

  return (
    <div role="group" aria-label={t('music.shift')} className="flex items-center text-sm text-soft">
      <span aria-hidden="true" className="mr-1">
        {t('music.shiftShort')}
      </span>
      <button type="button" aria-label={t('music.linesEarlier')} title={t('music.linesEarlier')} onClick={() => move(-STEP)} className={button}>
        <Minus size={16} aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-14 text-center font-semibold tabular-nums">
        {seconds} s
      </span>
      <button type="button" aria-label={t('music.linesLater')} title={t('music.linesLater')} onClick={() => move(STEP)} className={button}>
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

function Editor({ mbid, lyrics, onClose }: { mbid: string; lyrics?: Lyrics; onClose: () => void }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const save = useSaveLyrics(mbid)
  const hint = useId()
  const [draft, setDraft] = useState(lyrics?.source ?? '')

  const original = async () => {
    const mine = lyrics!.source
    await save.mutateAsync(null)
    onClose()
    notify(t('music.lyricsRestored'), { label: t('common.undo'), run: () => save.mutate(mine) })
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const text = draft.trim()
        // Sem mudança, ou nada escrito onde não havia nada: não há o que guardar.
        if (text === (lyrics?.source ?? '').trim()) return onClose()
        if (text) return save.mutate(text, { onSuccess: onClose })
        if (lyrics?.own) return save.mutate(null, { onSuccess: onClose })
        onClose()
      }}
    >
      <textarea
        aria-label={t('music.lyrics')}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={16}
        maxLength={20000}
        autoFocus
        aria-describedby={hint}
        className="w-full rounded-lg bg-sidebar p-3 text-base leading-7"
      />
      <p id={hint} className="text-[13px] text-quiet">
        {t('music.timesHint')}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={save.isPending}
          className="h-11 rounded-lg bg-ink px-4 text-sm font-bold text-sidebar"
        >
          {t('music.saveLyrics')}
        </button>
        <button type="button" onClick={onClose} className={`${BUTTON} !bg-transparent`}>
          {t('common.cancel')}
        </button>
        {lyrics?.own && (
          <button type="button" onClick={() => void original().catch(() => {})} className={BUTTON}>
            {t('music.originalLyrics')}
          </button>
        )}
      </div>
    </form>
  )
}
