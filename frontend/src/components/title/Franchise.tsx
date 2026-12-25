// A franquia de um título: a sequência, com o quanto dela já foi feito, e as
// expansões e edições, cada uma na sua prateleira.
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { isFuture } from '../../app/format'
import type { TitleInfo } from '../../app/titleData'
import { SlideRow } from '../ui/SlideRow'
import { RelatedCard, type Related } from './RelatedGrid'

type Props = { sequence: TitleInfo['sequence']; extras: Related[]; current: string; accent: string }

export function Franchise({ sequence, extras, current, accent }: Props) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-9">
      {sequence && (
        <Row title={t('title.franchise.sequence')} note={<Progress sequence={sequence} current={current} accent={accent} />} items={sequence.items} current={current} />
      )}
      {extras.length > 0 && <Row title={t('title.franchise.extras')} items={extras} />}
    </div>
  )
}

/** `current`: numerados na ordem, com o título desta página maior que os outros. */
function Row({ title, note, items, current }: { title: string; note?: ReactNode; items: Related[]; current?: string }) {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className="flex min-w-0 flex-col gap-3">
      <SlideRow
        heading={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <h2 id={heading} className="text-lg font-bold">
              {title}
            </h2>
            {note}
          </div>
        }
      >
        <ol aria-labelledby={heading} className="flex w-max min-w-full pb-1">
          {items.map((item, index) => {
            const here = item.media_id === current
            return (
              <li
                key={`${item.media_type}:${item.media_id}`}
                data-start={here || undefined}
                className={`flex-none ${here ? 'w-[164px] md:w-[190px]' : 'w-[136px] md:w-[150px]'}`}
              >
                <RelatedCard
                  item={item}
                  number={current ? index + 1 : undefined}
                  current={here}
                  // A altura da capa maior: as outras ficam de pé na mesma tábua.
                  coverHeight={current ? 'h-[14.25rem] md:h-[16.75rem]' : ''}
                />
              </li>
            )
          })}
        </ol>
      </SlideRow>
    </section>
  )
}

/** Quantas partes já foram concluídas, das que já saíram. */
function Progress({ sequence, current, accent }: { sequence: NonNullable<TitleInfo['sequence']>; current: string; accent: string }) {
  const { t } = useTranslation()
  const out = sequence.items.filter((item) => item.status === 'Completed' || !(item.release_date && isFuture(item.release_date)))
  const done = out.filter((item) => item.status === 'Completed').length
  const fill = (status: string | null) =>
    status === 'Completed' ? accent : status === 'In progress' || status === 'Paused' ? `color-mix(in srgb, ${accent} 45%, transparent)` : undefined

  return (
    <div className="flex min-w-0 flex-[1_1_16rem] flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
      <p>
        <span className="font-semibold">{t('title.franchise.done', { n: done, count: out.length })}</span>{' '}
        <span className="text-quiet">{sequence.name}</span>
      </p>
      {/* O texto já diz o mesmo: um pedaço por parte, na ordem. */}
      <div aria-hidden="true" className="flex h-3 w-full max-w-md min-w-32 flex-1 items-center gap-[3px]">
        {out.map((item) => (
          <span
            key={`${item.media_type}:${item.media_id}`}
            className={`min-w-0 flex-1 rounded-full bg-control ${item.media_id === current ? 'h-3 outline-2 -outline-offset-1 outline-ink' : 'h-2'}`}
            style={{ background: fill(item.status) }}
          />
        ))}
      </div>
    </div>
  )
}
