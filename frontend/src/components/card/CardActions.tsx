import { Ellipsis, ExternalLink, Heart } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useRefreshLibrary, useTitleChange } from '../../app/changes'
import { useNotify } from '../../app/notify'
import { yamtrackUrl } from '../../app/yamtrack'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import type { Title } from '../title'
import { TagEditor } from './TagEditor'

const ROUND = 'grid size-11 place-items-center rounded-full bg-black/75 text-ink hover:bg-black'
const ROW = 'flex h-11 items-center gap-3 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

/**
 * A barra sobre a capa e o painel do título. Com mouse ou teclado a barra
 * aparece sobre o card; no toque fica só o "⋯", sempre à vista.
 */
export function CardActions({ title }: { title: Title }) {
  const { t } = useTranslation()
  const notify = useNotify()
  const change = useTitleChange()
  const refresh = useRefreshLibrary()
  const changed = useRef(false)

  const toggleFavorite = () => change.mutate({ title, change: { favorite: !title.favorite } })

  return (
    <DialogRoot
      onOpenChange={(open) => {
        // Só ao fechar: com um filtro ligado, o card poderia sumir com o painel aberto.
        if (!open && changed.current) refresh()
        changed.current = false
      }}
    >
      <div className="absolute inset-x-0 bottom-0 flex justify-end gap-2 p-1.5 [@media(hover:hover)]:justify-center [@media(hover:hover)]:bg-linear-to-t [@media(hover:hover)]:from-black/80 [@media(hover:hover)]:pt-8 [@media(hover:hover)]:pb-2.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:transition-opacity [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-has-[:focus-visible]:opacity-100">
        <button
          type="button"
          aria-pressed={title.favorite}
          aria-label={t('card.favoriteOf', { title: title.title })}
          title={t('card.favorite')}
          onClick={() => change.mutate({ title, change: { favorite: !title.favorite } }, { onSuccess: refresh })}
          className={`${ROUND} [@media(hover:none)]:hidden`}
        >
          <Heart size={19} aria-hidden="true" fill={title.favorite ? 'currentColor' : 'none'} />
        </button>
        <DialogTrigger aria-label={t('card.moreOf', { title: title.title })} title={t('card.more')} className={ROUND}>
          <Ellipsis size={20} aria-hidden="true" />
        </DialogTrigger>
      </div>
      <DialogPanel title={title.title} description={t(`mediaOne.${title.media_type}`)} closeLabel={t('common.close')}>
        <button
          type="button"
          aria-pressed={title.favorite}
          onClick={() => {
            changed.current = true
            toggleFavorite()
          }}
          className={ROW}
        >
          <Heart size={18} aria-hidden="true" fill={title.favorite ? 'currentColor' : 'none'} />
          {t('card.favorite')}
        </button>
        <TagEditor
          tags={title.tags}
          onChange={(tags, message) => {
            changed.current = true
            change.mutate({ title, change: { tags } }, { onSuccess: () => notify(message) })
          }}
        />
        <a href={yamtrackUrl(title.yamtrack_url)} className={ROW}>
          <ExternalLink size={18} aria-hidden="true" />
          {t('common.openInYamtrack')}
        </a>
      </DialogPanel>
    </DialogRoot>
  )
}
