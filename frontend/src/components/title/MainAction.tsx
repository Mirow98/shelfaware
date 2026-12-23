import { useTranslation } from 'react-i18next'
import { useQuickAction } from '../../app/record'
import type { TitleInfo } from '../../app/titleData'
import { asksAmount, QUICK_ICONS } from '../card/quick'
import { QuickSection } from '../card/QuickSection'
import type { Title } from '../title'

const MAIN =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 font-bold text-sidebar aria-disabled:opacity-60'

/** O botão grande: o mesmo registro rápido do card, dizendo o que vai gravar. */
export function MainAction({ title, info }: { title: Title; info?: TitleInfo }) {
  const { t } = useTranslation()
  const quick = useQuickAction()
  const kind = title.quick_action
  if (!kind) return null

  const record = (amount?: number) => {
    if (!quick.isPending) quick.mutate({ title, amount })
  }

  if (asksAmount(kind)) {
    return <QuickSection kind={kind} busy={quick.isPending} focus={false} onRecord={record} />
  }

  let label = t(`quick.label.${kind}`)
  let nothing = false
  if (title.media_type === 'anime') label = t('title.watchNumber', { n: title.progress + 1 })
  if (title.media_type === 'tv' && info) {
    const next = info.up_next
    nothing = !next?.released
    label = nothing
      ? t('title.upToDate')
      : t(next!.seen ? 'title.rewatchEpisode' : 'title.watchEpisode', { season: next!.season, episode: next!.episode })
  }
  const Icon = QUICK_ICONS[kind]

  return (
    <button
      type="button"
      aria-disabled={quick.isPending || nothing}
      aria-busy={quick.isPending}
      onClick={() => !nothing && record()}
      className={MAIN}
    >
      <Icon size={18} aria-hidden="true" />
      {quick.isPending ? t('card.saving') : label}
    </button>
  )
}
