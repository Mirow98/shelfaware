import { Ellipsis, Heart, History } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TitleData, TitleInfo } from '../../app/titleData'
import { yamtrackUrl } from '../../app/yamtrack'
import { ScoreStepper } from '../card/ScoreStepper'
import type { Title } from '../title'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { EditDialog } from './EditDialog'
import { ListsAndTags } from './ListsAndTags'
import { NumberRows } from './Numbers'
import { useTitleSave } from './useTitleSave'

const BUTTON = 'flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-white/10 px-3 text-sm font-semibold hover:bg-white/15'
const ROW = 'flex h-11 flex-none items-center gap-3 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

export function FavoriteButton({ title, className }: { title: Title; className: string }) {
  const { t } = useTranslation()
  const { save } = useTitleSave(title)
  return (
    <button
      type="button"
      aria-pressed={title.favorite}
      aria-label={t('card.favoriteOf', { title: title.title })}
      title={t('card.favorite')}
      onClick={() => save({ favorite: !title.favorite })}
      className={className}
    >
      <Heart size={19} aria-hidden="true" fill={title.favorite ? 'currentColor' : 'none'} />
    </button>
  )
}

/** Histórico, listas, tags e favorito, no painel de telas largas. */
export function SecondaryActions({ title, data }: { title: Title; data: TitleData }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <EditDialog title={title} data={data} className={BUTTON} />
        <a href={yamtrackUrl(title.yamtrack_url)} className={BUTTON}>
          <History size={17} aria-hidden="true" />
          {t('title.history')}
        </a>
      </div>
      <div className="flex gap-2">
        <ListsAndTags title={title} className={BUTTON} />
        <FavoriteButton title={title} className="grid size-11 flex-none place-items-center rounded-lg bg-white/10 hover:bg-white/15" />
      </div>
    </div>
  )
}

/** No celular, o que não cabe na tela fica no "⋯". */
export function MoreSheet({ title, data, info }: { title: Title; data: TitleData; info?: TitleInfo }) {
  const { t } = useTranslation()
  const { save } = useTitleSave(title)
  return (
    <DialogRoot>
      <DialogTrigger
        aria-label={t('card.moreOf', { title: title.title })}
        className="grid size-11 place-items-center rounded-full hover:bg-black/25"
      >
        <Ellipsis size={22} aria-hidden="true" />
      </DialogTrigger>
      <DialogPanel title={title.title} description={t(`mediaOne.${title.media_type}`)} closeLabel={t('common.close')}>
        <section aria-label={t('card.scoreLabel')} className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{t('card.scoreLabel')}</h3>
          <div className="flex flex-wrap gap-2">
            <ScoreStepper
              key={title.score ?? 'none'}
              value={title.score}
              button="grid size-11 flex-none place-items-center rounded-lg bg-control hover:bg-selected"
              onSave={(score) => save({ score }, t('card.scoreSaved'))}
            />
          </div>
        </section>
        {data.numbers && <NumberRows title={title} data={data} info={info} />}
        <EditDialog title={title} data={data} className={ROW} />
        <ListsAndTags title={title} className={ROW} />
        <a href={yamtrackUrl(title.yamtrack_url)} className={ROW}>
          <History size={18} aria-hidden="true" />
          {t('title.history')}
        </a>
      </DialogPanel>
    </DialogRoot>
  )
}
