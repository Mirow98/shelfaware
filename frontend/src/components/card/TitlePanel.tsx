import { ExternalLink, Heart, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { components } from '../../api/schema'
import { useRemoveTitle } from '../../app/recording'
import { yamtrackUrl } from '../../app/yamtrack'
import { RemoveConfirm } from '../RemoveConfirm'
import { formatScore, type Title } from '../title'
import { ListPicker } from './ListPicker'
import { QuickSection } from './QuickSection'
import { ScoreStepper } from './ScoreStepper'
import { StatusPicker } from './StatusPicker'
import { TagEditor } from './TagEditor'

type Change = components['schemas']['PatchedTitleChange']

const ROW = 'flex h-11 flex-none items-center gap-3 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'
const STEP = 'grid size-11 flex-none place-items-center rounded-lg bg-control hover:bg-selected'

type Props = {
  title: Title
  saving: boolean
  recording: boolean
  focusAmount: boolean
  onRecord: (amount?: number) => void
  onSave: (change: Change, message?: string) => void
}

export function TitlePanel({ title, saving, recording, focusAmount, onRecord, onSave }: Props) {
  const { t, i18n } = useTranslation()
  const score = title.score === null ? null : formatScore(title.score, i18n.language)
  const [removing, setRemoving] = useState(false)
  const remove = useRemoveTitle()

  return (
    <>
      {title.quick_action && (
        <QuickSection kind={title.quick_action} busy={recording} focus={focusAmount} onRecord={onRecord} />
      )}

      <button type="button" aria-pressed={title.favorite} onClick={() => onSave({ favorite: !title.favorite })} className={ROW}>
        <Heart size={18} aria-hidden="true" fill={title.favorite ? 'currentColor' : 'none'} />
        {t('card.favorite')}
      </button>

      <StatusPicker title={title} saving={saving} onChange={(status, date) => onSave({ status, date }, t('card.statusSaved'))} />

      <section aria-label={t('card.scoreLabel')} className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">{t('card.scoreLabel')}</h3>
        <p className="text-sm text-quiet">{score === null ? t('library.unrated') : t('card.score', { score })}</p>
        <div className="flex flex-wrap gap-2">
          <ScoreStepper
            // Recomeça da nota gravada quando ela muda.
            key={title.score ?? 'none'}
            value={title.score}
            button={STEP}
            onSave={(next) => onSave({ score: next }, t('card.scoreSaved'))}
          />
          {score !== null && (
            <button type="button" onClick={() => onSave({ score: null }, t('card.scoreRemoved'))} className={ROW}>
              <Trash2 size={16} aria-hidden="true" />
              {t('card.removeScore')}
            </button>
          )}
        </div>
      </section>

      <ListPicker title={title} />

      <TagEditor tags={title.tags} onChange={(tags, message) => onSave({ tags }, message)} />

      <a href={yamtrackUrl(title.yamtrack_url)} className={ROW}>
        <ExternalLink size={18} aria-hidden="true" />
        {t('common.openInYamtrack')}
      </a>

      <button type="button" onClick={() => setRemoving(true)} className={ROW}>
        <Trash2 size={18} aria-hidden="true" />
        {t('remove.action')}
      </button>
      <RemoveConfirm title={title.title} open={removing} onClose={() => setRemoving(false)} onConfirm={() => remove.mutate(title)} />
    </>
  )
}
