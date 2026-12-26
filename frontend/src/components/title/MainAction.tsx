import { useTranslation } from 'react-i18next'
import { useQuickAction } from '../../app/record'
import { useWatchEpisode } from '../../app/recording'
import type { TitleInfo } from '../../app/titleData'
import { asksAmount, QUICK_ICONS } from '../card/quick'
import { QuickSection } from '../card/QuickSection'
import type { Title } from '../title'
import { useAskWhen } from './useAskWhen'

const MAIN =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 font-bold text-sidebar aria-disabled:opacity-60'

/** O botão grande: o mesmo registro rápido do card, dizendo o que vai gravar. */
export function MainAction({ title, info }: { title: Title; info?: TitleInfo }) {
  const { t } = useTranslation()
  const quick = useQuickAction()
  const watch = useWatchEpisode()
  const { ask, dialog } = useAskWhen()
  const kind = title.quick_action
  const busy = quick.isPending || watch.isPending
  if (!kind) return null

  const record = (amount?: number) => {
    if (!busy) quick.mutate({ title, amount })
  }

  if (asksAmount(kind)) {
    return <QuickSection kind={kind} busy={quick.isPending} onRecord={record} />
  }

  let label = t(`quick.label.${kind}`)
  let nothing = false
  // Numa série, o registro é o episódio que vem a seguir.
  let episode: TitleInfo['up_next'] = null
  // Num anime, é o que vem depois do mais adiantado, mesmo com buracos atrás.
  const number = title.next_episode ?? title.progress + 1
  if (title.media_type === 'anime') {
    nothing = !!info?.episodes && number > info.episodes
    label = nothing ? t('title.upToDate') : t('title.watchNumber', { n: number })
  }
  if (title.media_type === 'tv' && info) {
    const next = info.up_next
    nothing = !next?.released
    if (next?.released) episode = next
    label = nothing
      ? t('title.upToDate')
      : t(next!.seen ? 'title.rewatchEpisode' : 'title.watchEpisode', { season: next!.season, episode: next!.episode })
  }
  const Icon = QUICK_ICONS[kind]

  const press = () => {
    const code = episode && t('title.code', { season: episode.season, episode: episode.episode })
    // Rever grava o episódio que o botão diz; o resto, o que o servidor decidir.
    if (episode?.seen) {
      const { season, episode: number } = episode
      return ask({
        heading: title.title,
        question: t('again.whenEpisode', { code }),
        run: (date) => watch.mutate({ title, season, episode: number, date }),
      })
    }
    const question = code
      ? t('when.episode', { code })
      : title.media_type === 'anime'
        ? t('when.number', { n: number })
        : t('when.question')
    ask({ heading: title.title, question, run: (date) => quick.mutate({ title, date }) })
  }

  return (
    <>
      <button
        type="button"
        aria-disabled={busy || nothing}
        aria-busy={busy}
        onClick={() => {
          if (busy || nothing) return
          press()
        }}
        className={MAIN}
      >
        <Icon size={18} aria-hidden="true" />
        {busy ? t('card.saving') : label}
      </button>
      {dialog}
    </>
  )
}
