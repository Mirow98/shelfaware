import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuickAction } from '../../app/record'
import { useWatchEpisode } from '../../app/recording'
import type { TitleInfo } from '../../app/titleData'
import { asksAmount, QUICK_ICONS } from '../card/quick'
import { QuickSection } from '../card/QuickSection'
import type { Title } from '../title'
import { WhenDialog } from './WhenDialog'

const MAIN =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 font-bold text-sidebar aria-disabled:opacity-60'

/** O botão grande: o mesmo registro rápido do card, dizendo o que vai gravar. */
export function MainAction({ title, info, time }: { title: Title; info?: TitleInfo; time: boolean }) {
  const { t } = useTranslation()
  const quick = useQuickAction()
  const watch = useWatchEpisode()
  const [asking, setAsking] = useState(false)
  const kind = title.quick_action
  const busy = quick.isPending || watch.isPending
  if (!kind) return null

  const record = (amount?: number) => {
    if (!busy) quick.mutate({ title, amount })
  }

  if (asksAmount(kind)) {
    return <QuickSection kind={kind} busy={quick.isPending} focus={false} onRecord={record} />
  }

  let label = t(`quick.label.${kind}`)
  let nothing = false
  // Rever pergunta quando foi; o primeiro registro vale como agora.
  let again: TitleInfo['up_next'] = null
  if (title.media_type === 'anime') label = t('title.watchNumber', { n: title.progress + 1 })
  if (title.media_type === 'tv' && info) {
    const next = info.up_next
    nothing = !next?.released
    if (next?.released && next.seen) again = next
    label = nothing
      ? t('title.upToDate')
      : t(next!.seen ? 'title.rewatchEpisode' : 'title.watchEpisode', { season: next!.season, episode: next!.episode })
  }
  const Icon = QUICK_ICONS[kind]

  return (
    <>
      <button
        type="button"
        aria-disabled={busy || nothing}
        aria-busy={busy}
        onClick={() => {
          if (busy || nothing) return
          if (again) setAsking(true)
          else record()
        }}
        className={MAIN}
      >
        <Icon size={18} aria-hidden="true" />
        {busy ? t('card.saving') : label}
      </button>
      {asking && again && (
        <WhenDialog
          title={title}
          question={t('again.whenEpisode', { code: t('title.code', { season: again.season, episode: again.episode }) })}
          time={time}
          onConfirm={(date) => watch.mutate({ title, season: again.season, episode: again.episode, date })}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}
