import { useTranslation } from 'react-i18next'
import { resultLine, type Result } from '../../app/catalogue'
import type { Status } from '../../routes/library-search'
import { Board } from '../Card'
import { CoverLink } from '../CoverLink'
import { MediaIcon } from '../icons'
import { mediaColor } from '../media'
import { Poster } from '../Poster'
import { AddMenu } from './AddMenu'
import { StatusIcon } from '../title/StatusIcon'

/** Um resultado do catálogo: entra na biblioteca ou diz que já está nela. */
export function CatalogueCard({ result }: { result: Result }) {
  const { t } = useTranslation()

  return (
    <article className="relative min-w-0">
      <div className="px-[9px]">
        <div className="relative">
          <CoverLink item={result} className="block rounded-t">
            <Poster title={result} bare={!result.status} />
          </CoverLink>
          {!result.status && (
            <div className="absolute inset-x-0 bottom-0 flex justify-center p-2">
              <AddMenu
                result={result}
                className="flex h-11 items-center gap-2 rounded-full bg-black/80 px-4 text-sm font-semibold hover:bg-black"
              />
            </div>
          )}
        </div>
      </div>
      <Board color={mediaColor(result.media_type)} />
      <div className="px-[9px] pt-2.5">
        <p className="truncate text-sm leading-5 font-semibold" title={result.title}>
          {result.title}
        </p>
        {result.english && (
          <p className="truncate text-[13px] leading-[18px] text-soft" title={result.english}>
            {result.english}
          </p>
        )}
        <p className="mt-[3px] flex items-center gap-1.5 text-[13px] leading-[18px] text-quiet">
          {result.status ? (
            <>
              <StatusIcon status={result.status as Status} size={14} className="flex-none text-ink" />
              <span className="truncate text-ink">
                <span className="sr-only">{t('online.inLibrary')} </span>
                {t(`status.${result.status}`, { context: result.media_type })}
              </span>
            </>
          ) : (
            <>
              <MediaIcon type={result.media_type} size={14} className="flex-none" />
              <span className="truncate">{resultLine(result, t)}</span>
            </>
          )}
        </p>
      </div>
    </article>
  )
}
