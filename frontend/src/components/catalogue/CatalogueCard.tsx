import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdd, type Result } from '../../app/catalogue'
import { yamtrackUrl } from '../../app/yamtrack'
import { STATUSES, type Status } from '../../routes/library-search'
import { Board } from '../Card'
import { MediaIcon } from '../icons'
import { mediaColor } from '../media'
import { Poster } from '../Poster'
import { DialogPanel, DialogRoot } from '../ui/dialog'
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuTrigger } from '../ui/menu'

// "Na fila" primeiro: é o que mais se faz com um título que se acabou de achar.
const ADD_AS: Status[] = ['Planning', ...STATUSES.filter((status) => status !== 'Planning')]

/** Um resultado do catálogo: entra na biblioteca ou diz que já está nela. */
export function CatalogueCard({ result }: { result: Result }) {
  const { t } = useTranslation()
  const add = useAdd()
  const [confirming, setConfirming] = useState(false)

  const choose = (status: Status) => {
    // Acrescentar uma série como concluída marca todos os episódios lançados.
    if (status === 'Completed' && result.media_type === 'tv') return setConfirming(true)
    add.mutate({ result, status })
  }

  return (
    <article className="relative min-w-0">
      <div className="px-[9px]">
        <div className="relative">
          <a href={yamtrackUrl(result.yamtrack_url)} aria-label={result.title} className="block rounded-t">
            <Poster title={result} bare={!result.status} />
          </a>
          {!result.status && (
            <div className="absolute inset-x-0 bottom-0 flex justify-center p-2">
              <MenuRoot>
                <MenuTrigger
                  aria-label={t('online.addOf', { title: result.title })}
                  disabled={add.isPending}
                  className="flex h-11 items-center gap-2 rounded-full bg-black/80 px-4 text-sm font-semibold hover:bg-black"
                >
                  <Plus size={17} aria-hidden="true" />
                  {t(add.isPending ? 'card.saving' : 'online.add')}
                </MenuTrigger>
                <MenuContent>
                  <MenuLabel>{t('online.addAs')}</MenuLabel>
                  {ADD_AS.map((status) => (
                    <MenuItem key={status} onSelect={() => choose(status)}>
                      {t(`status.${status}`)}
                    </MenuItem>
                  ))}
                </MenuContent>
              </MenuRoot>
            </div>
          )}
        </div>
      </div>
      <Board color={mediaColor(result.media_type)} />
      <div className="px-[9px] pt-2.5">
        <p className="truncate text-sm leading-5 font-semibold" title={result.title}>
          {result.title}
        </p>
        <p className="mt-[3px] flex items-center gap-1.5 text-[13px] leading-[18px] text-quiet">
          {result.status ? (
            <>
              <Check size={14} aria-hidden="true" className="flex-none text-ink" />
              <span className="truncate text-ink">
                <span className="sr-only">{t('online.inLibrary')} </span>
                {t(`status.${result.status}`)}
              </span>
            </>
          ) : (
            <>
              <MediaIcon type={result.media_type} size={14} className="flex-none" />
              <span className="truncate">{t(`mediaOne.${result.media_type}`)}</span>
            </>
          )}
        </p>
      </div>

      <DialogRoot open={confirming} onOpenChange={setConfirming}>
        <DialogPanel title={result.title} description={t('card.completeSeries')} closeLabel={t('common.close')}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                add.mutate({ result, status: 'Completed' })
              }}
              className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar"
            >
              {t('card.completeConfirm')}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="h-11 rounded-lg bg-control px-4 text-sm font-semibold">
              {t('common.cancel')}
            </button>
          </div>
        </DialogPanel>
      </DialogRoot>
    </article>
  )
}
