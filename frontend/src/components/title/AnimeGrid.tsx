// O Yamtrack guarda um anime como um contador: os episódios são uma grade de números.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAnimeProgress } from '../../app/recording'
import type { Title } from '../title'
import { Chip } from '../ui/chip'
import { ConfirmDialog } from '../ui/confirm'
import { useAskWhen } from './useAskWhen'

const BLOCK = 100

export function AnimeGrid({ title, total }: { title: Title; total: number | null }) {
  const { t } = useTranslation()
  const save = useAnimeProgress()
  const { ask, dialog } = useAskWhen()
  const watched = title.progress
  // Sem o total, a grade vai até o próximo.
  const last = Math.max(total ?? watched + 1, watched, 1)
  const [block, setBlock] = useState(() => Math.floor(Math.min(watched, last - 1) / BLOCK))
  const [lowering, setLowering] = useState<number | null>(null)
  const first = block * BLOCK + 1
  const numbers = Array.from({ length: Math.min(BLOCK, last - first + 1) }, (_, index) => first + index)

  const press = (number: number) => {
    if (save.isPending) return
    if (number > watched) {
      return ask({
        heading: title.title,
        question: t('when.number', { n: number }),
        run: (date) => save.mutate({ title, to: number, date }),
      })
    }
    // No último visto, desmarca; antes dele, volta até o número apertado.
    setLowering(number === watched ? number - 1 : number)
  }

  return (
    <div className="flex flex-col gap-4">
      {last > BLOCK && (
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t('episode.blocks')}>
          {Array.from({ length: Math.ceil(last / BLOCK) }, (_, index) => (
            <Chip key={index} on={index === block} onClick={() => setBlock(index)}>
              {index * BLOCK + 1}–{Math.min((index + 1) * BLOCK, last)}
            </Chip>
          ))}
        </div>
      )}
      <ul className="grid max-w-3xl grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2" aria-busy={save.isPending}>
        {numbers.map((number) => (
          <li key={number}>
            <button
              type="button"
              aria-label={t('episode.number', { n: number })}
              aria-pressed={number <= watched}
              aria-disabled={save.isPending}
              onClick={() => press(number)}
              // Visto se vê pelo preenchimento claro e pela barra embaixo, não só pela cor.
              className="h-11 w-full rounded-lg bg-control text-sm font-semibold hover:bg-selected aria-pressed:bg-ink aria-pressed:text-sidebar aria-pressed:shadow-[inset_0_-4px_0_rgb(0_0_0/0.4)]"
            >
              {number}
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={lowering !== null}
        title={title.title}
        description={t('episode.lower', { n: lowering })}
        confirm={t('episode.lowerButton', { n: lowering })}
        cancel={t('common.cancel')}
        closeLabel={t('common.close')}
        onConfirm={() => save.mutate({ title, to: lowering! })}
        onClose={() => setLowering(null)}
      />
      {dialog}
    </div>
  )
}
