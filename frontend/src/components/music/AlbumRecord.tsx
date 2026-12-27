// O que a pessoa diz de um álbum, na página dele e no painel de uma música.
import { ChevronDown, Heart, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay } from '../../app/format'
import { useAlbumAction, type AlbumPage } from '../../app/music'
import { STATUSES, type Status } from '../../routes/library-search'
import { StatusIcon } from '../title/StatusIcon'
import { useAskWhen } from '../title/useAskWhen'
import { ConfirmDialog } from '../ui/confirm'
import { MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuSeparator, MenuTrigger } from '../ui/menu'

const WIDE_BUTTON = 'flex h-12 w-full flex-none items-center gap-3 rounded-lg bg-white/10 px-4 font-semibold hover:bg-white/15'

/** O que a pessoa diz do álbum: status, datas, anotação e favorito. */
export function AlbumRecord({ album }: { album: AlbumPage }) {
  const { t, i18n } = useTranslation()
  const action = useAlbumAction(album)
  const { ask, dialog } = useAskWhen()
  const [removing, setRemoving] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const { entry } = album
  const question = { heading: album.title, question: t('music.askHeard') }

  if (!entry) {
    return (
      <>
        <button
          type="button"
          disabled={action.isPending}
          onClick={() => action.mutate({ kind: 'add', status: 'Planning' })}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 font-bold text-sidebar"
        >
          <Plus size={18} aria-hidden="true" />
          {t('music.wantAdd')}
        </button>
        <button
          type="button"
          disabled={action.isPending}
          onClick={() => ask({ ...question, run: (date) => action.mutate({ kind: 'add', status: 'Completed', date }) })}
          className={`${WIDE_BUTTON} justify-center`}
        >
          {t('music.heardAdd')}
        </button>
        {dialog}
      </>
    )
  }

  const status = entry.status as Status
  const choose = (next: string) => {
    if (next === status) return
    if (next !== 'Completed') return action.mutate({ kind: 'change', change: { status: next as Status } })
    ask({ ...question, run: (date) => action.mutate({ kind: 'change', change: { status: 'Completed', date } }) }, trigger)
  }

  return (
    <>
      <MenuRoot>
        <MenuTrigger
          ref={trigger}
          aria-label={`${t('card.status')}: ${t(`status.${status}`, { context: 'music' })}`}
          className={WIDE_BUTTON}
        >
          <StatusIcon status={status} />
          <span className="flex-1 text-left">{t(`status.${status}`, { context: 'music' })}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuContent>
          <MenuRadioGroup value={status} onValueChange={choose}>
            {STATUSES.map((one) => (
              <MenuRadioItem key={one} value={one}>
                <StatusIcon status={one} />
                {t(`status.${one}`, { context: 'music' })}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem onSelect={() => setRemoving(true)}>
            <Trash2 size={16} aria-hidden="true" />
            {t('music.remove')}
          </MenuItem>
        </MenuContent>
      </MenuRoot>
      {status === 'Completed' && (
        <button
          type="button"
          onClick={() => ask({ ...question, run: (date) => action.mutate({ kind: 'again', date }) })}
          className={WIDE_BUTTON}
        >
          <RotateCcw size={18} aria-hidden="true" />
          {t('music.heardAgain')}
        </button>
      )}
      <button
        type="button"
        aria-pressed={entry.favorite}
        onClick={() => action.mutate({ kind: 'change', change: { favorite: !entry.favorite } })}
        className={WIDE_BUTTON}
      >
        <Heart size={18} aria-hidden="true" fill={entry.favorite ? 'currentColor' : 'none'} />
        {t('music.heartAlbum')}
      </button>

      {entry.hearings.length > 0 && (
        <section aria-label={t('music.heardOn')} className="rounded-lg bg-white/5 px-4 py-3">
          <h2 className="text-xs text-soft">{t('music.heardOn')}</h2>
          <ul>
            {entry.hearings.map((hearing) => {
              const date = hearing.heard_at ? formatDay(hearing.heard_at, i18n.language) : t('when.none')
              return (
                <li key={hearing.id} className="flex items-center gap-2">
                  <span className="flex-1 font-semibold">{date}</span>
                  <button
                    type="button"
                    aria-label={t('music.removeHearing', { date })}
                    onClick={() => action.mutate({ kind: 'unhear', id: hearing.id })}
                    className="grid size-9 place-items-center rounded-full text-quiet hover:bg-control hover:text-ink"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <Note key={entry.note} note={entry.note} onSave={(note) => action.mutate({ kind: 'change', change: { note } })} />
      {dialog}
      <ConfirmDialog
        open={removing}
        title={t('music.removeAsk', { title: album.title })}
        description={t('music.removeHelp')}
        confirm={t('remove.confirm')}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => action.mutate({ kind: 'remove' })}
        onClose={() => setRemoving(false)}
      />
    </>
  )
}

function Note({ note, onSave }: { note: string; onSave: (note: string) => void }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(note)
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(draft)
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-soft">
        {t('music.note')}
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={3}
          maxLength={5000}
          className="rounded-lg bg-white/10 p-3 text-sm text-ink"
        />
      </label>
      {draft !== note && (
        <button type="submit" className="h-11 self-start rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
          {t('music.saveNote')}
        </button>
      )}
    </form>
  )
}
