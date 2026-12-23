import { useTranslation } from 'react-i18next'
import type { Addable } from '../../app/catalogue'
import type { TitleData, TitleInfo } from '../../app/titleData'
import { AddMenu } from '../catalogue/AddMenu'
import { SecondaryActions } from './Actions'
import { Again } from './Again'
import { MainAction } from './MainAction'
import { NumberRows, ProgressSummary } from './Numbers'
import { StatusMenu } from './StatusMenu'
import { useTitleSave } from './useTitleSave'
import type { Title } from '../title'

type Props = {
  data: TitleData
  info?: TitleInfo
  result: Addable
  accent: string
  /** No celular, só o essencial; o resto está no "⋯". */
  compact: boolean
}

export function StatusPanel({ data, info, result, accent, compact }: Props) {
  const { t } = useTranslation()

  return (
    <section
      aria-label={t('title.yours')}
      className={compact ? 'flex flex-col gap-3' : 'flex flex-col gap-4 rounded-xl bg-black/30 p-4'}
    >
      {data.title ? (
        <Tracked title={data.title} data={data} info={info} accent={accent} compact={compact} />
      ) : (
        <>
          <p className="text-sm text-soft">{t('title.notInLibrary')}</p>
          <AddMenu
            result={result}
            className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-ink px-4 font-bold text-sidebar"
          />
        </>
      )}
    </section>
  )
}

type TrackedProps = Omit<Props, 'result'> & { title: Title }

function Tracked({ title, data, info, accent, compact }: TrackedProps) {
  const { t } = useTranslation()
  const { save, savingStatus } = useTitleSave(title)

  return (
    <>
      <StatusMenu title={title} saving={savingStatus} onChange={(status) => save({ status }, t('card.statusSaved'))} />
      <MainAction title={title} info={info} time={data.track_time} />
      <Again title={title} time={data.track_time} />
      {data.numbers && <ProgressSummary title={title} data={data} info={info} accent={accent} />}
      {!compact && (
        <>
          {data.numbers && <NumberRows title={title} data={data} info={info} />}
          <SecondaryActions title={title} data={data} />
        </>
      )}
    </>
  )
}
