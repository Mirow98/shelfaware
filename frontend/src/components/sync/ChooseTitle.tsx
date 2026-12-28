// Qual título do catálogo é este nome do serviço.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSyncSearch, useTitleAnswer, type SyncTitle } from '../../app/sync'
import { FIELD } from '../title/fields'
import { Chip } from '../ui/chip'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { Found, Thumb } from './parts'
import { named, PRIMARY, SECONDARY } from './shared'

const TYPES = ['movie', 'tv'] as const

type Props = { title: SyncTitle; onClose: () => void; onChosen?: (name: string) => void }

export function ChooseTitle({ title, onClose, onChosen }: Props) {
  const { t } = useTranslation()
  const [media, setMedia] = useState<(typeof TYPES)[number]>(title.named_kind === 'movie' ? 'movie' : 'tv')
  const [text, setText] = useState(title.name)
  const [query, setQuery] = useState(title.name)
  const search = useSyncSearch(media, query)
  const answer = useTitleAnswer()
  const results = search.data

  return (
    <DialogRoot open onOpenChange={(open) => !open && onClose()}>
      <DialogPanel
        title={t('sync.choose.title', { name: title.name })}
        description={t('sync.choose.hint')}
        closeLabel={t('common.close')}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            setQuery(text.trim())
          }}
          className="flex flex-col gap-3"
        >
          <div role="group" aria-label={t('sync.choose.type')} className="flex gap-2">
            {TYPES.map((type) => (
              <Chip key={type} on={media === type} onClick={() => setMedia(type)}>
                {t(`media.${type}`)}
              </Chip>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-label={t('sync.choose.text')}
              className={FIELD}
            />
            <button type="submit" className={PRIMARY}>
              {t('sync.choose.search')}
            </button>
          </div>
        </form>
        {search.isFetching && <p className="text-sm text-quiet">{t('sync.choose.searching')}</p>}
        {search.isError && (
          <p role="alert" className="text-sm">
            {t('sync.choose.failed')}
          </p>
        )}
        {results?.length === 0 && <p className="text-sm text-quiet">{t('sync.choose.nothing')}</p>}
        <ul className="flex flex-col gap-2">
          {results?.map((result) => (
            <li key={result.media_id} className="flex items-center gap-3">
              <Thumb image={result.image} />
              <Found result={result} />
              <button
                type="button"
                aria-label={t('sync.choose.useOf', { title: named(result.title, result.year) })}
                onClick={() => {
                  answer.mutate({ id: title.id, action: 'choose', media_type: media, media_id: result.media_id })
                  onChosen?.(named(result.title, result.year))
                  onClose()
                }}
                className={SECONDARY}
              >
                {t('sync.choose.use')}
              </button>
            </li>
          ))}
        </ul>
      </DialogPanel>
    </DialogRoot>
  )
}
