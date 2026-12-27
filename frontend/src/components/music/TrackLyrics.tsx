// A letra da música: a do LRCLIB, ou a que a pessoa escreveu, que só ela vê.
import { PenLine } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLyrics, useSaveLyrics, type Lyrics } from '../../app/music'
import { useNotify } from '../../app/notify'
import { useDelayed } from '../../app/useDelayed'

const BUTTON = 'flex h-11 items-center gap-2 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

export function TrackLyrics({ mbid }: { mbid: string }) {
  const { t } = useTranslation()
  const query = useLyrics(mbid)
  const [editing, setEditing] = useState(false)
  const slow = useDelayed(!query.data && !query.isError)
  const lyrics = query.data
  const written = lyrics?.state === 'found'

  return (
    <section aria-label={t('music.lyrics')} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('music.lyrics')}</h2>
        {!editing && (lyrics || query.isError) && (
          <button type="button" onClick={() => setEditing(true)} className={`${BUTTON} !bg-transparent`}>
            <PenLine size={16} aria-hidden="true" />
            {t(written ? 'music.editLyrics' : 'music.pasteLyrics')}
          </button>
        )}
      </div>

      {editing ? (
        <Editor mbid={mbid} lyrics={lyrics} onClose={() => setEditing(false)} />
      ) : lyrics ? (
        written ? (
          // Texto puro: o que vier de fora nunca é lido como HTML.
          <p className="text-lg leading-8 break-words whitespace-pre-line">{lyrics.text}</p>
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

function Editor({ mbid, lyrics, onClose }: { mbid: string; lyrics?: Lyrics; onClose: () => void }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const save = useSaveLyrics(mbid)
  const [draft, setDraft] = useState(lyrics?.text ?? '')

  const original = async () => {
    const mine = lyrics!.text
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
        if (text === (lyrics?.text ?? '')) return onClose()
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
        className="w-full rounded-lg bg-sidebar p-3 text-base leading-7"
      />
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
