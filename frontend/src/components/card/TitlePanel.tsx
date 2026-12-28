import { ExternalLink, Heart, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { components } from '../../api/schema'
import type { NoticeAction } from '../../app/notify'
import { useRemoveTitle } from '../../app/recording'
import { useScore } from '../../app/score'
import { yamtrackUrl } from '../../app/yamtrack'
import { RemoveConfirm } from '../RemoveConfirm'
import { keyOf, type Title } from '../title'
import { AnimeMoves } from './AnimeMoves'
import { ListPicker } from './ListPicker'
import { QuickSection } from './QuickSection'
import { AverageNote } from '../title/AverageNote'
import { ScoreField } from './ScoreField'
import { StatusPicker } from './StatusPicker'
import { TagEditor } from './TagEditor'

type Change = components['schemas']['PatchedTitleChange']

const ROW = 'flex h-11 flex-none items-center gap-3 rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected'

type Props = {
  title: Title
  saving: boolean
  recording: boolean
  onRecord: (amount?: number) => void
  onSave: (change: Change, message?: string, action?: NoticeAction) => void
  /** O card muda de grupo: o painel fecha. */
  onRegroup: () => void
}

export function TitlePanel({ title, saving, recording, onRecord, onSave, onRegroup }: Props) {
  const { t } = useTranslation()
  const score = useScore(title.score, (next, message, action) => onSave({ score: next }, message, action))
  const [removing, setRemoving] = useState(false)
  const remove = useRemoveTitle()

  return (
    <>
      {title.quick_action && (
        <QuickSection kind={title.quick_action} busy={recording} onRecord={onRecord} />
      )}

      <button type="button" aria-pressed={title.favorite} onClick={() => onSave({ favorite: !title.favorite })} className={ROW}>
        <Heart size={18} aria-hidden="true" fill={title.favorite ? 'currentColor' : 'none'} />
        {t('card.favorite')}
      </button>

      <StatusPicker title={title} saving={saving} onChange={(status, date) => onSave({ status, date }, t('card.statusSaved'))} />

      <ScoreField value={title.score} onChange={score} />
      <AverageNote average={title.average} />

      <ListPicker title={title} />

      <TagEditor tags={title.tags} onChange={(tags, message, action) => onSave({ tags }, message, action)} />

      {title.media_type === 'anime' && title.source === 'mal' && (
        <AnimeMoves
          title={title}
          grouped={!!title.group && title.group.entries > 1}
          moved={!!title.moved}
          isOwn={(other) => keyOf(other) === keyOf(title)}
          onDone={onRegroup}
        />
      )}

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
