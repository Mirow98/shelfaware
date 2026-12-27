// A moldura das páginas de álbum, artista e faixa: o que aparece enquanto não
// há o que mostrar, e o fundo tirado da capa.
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HttpError } from '../../app/session'
import { useDelayed } from '../../app/useDelayed'
import { Notice } from '../states'
import { BackButton } from '../title/BackButton'

export function MusicPage<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const { t } = useTranslation()
  const slow = useDelayed(!query.data && !query.isError)

  if (query.data) return <>{children(query.data)}</>
  if (query.isError) {
    const status = query.error instanceof HttpError ? query.error.status : undefined
    return (
      <div className="px-4 pt-20 md:px-7">
        <Notice
          role="alert"
          message={t(status === 404 ? 'music.notFound' : status === 503 ? 'music.busy' : 'music.loadFailed')}
        >
          {status === 404 ? (
            <BackButton />
          ) : (
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="h-11 rounded-lg bg-ink px-5 font-bold text-sidebar"
            >
              {t('common.retry')}
            </button>
          )}
        </Notice>
      </div>
    )
  }
  return (
    <div role="status" className="px-4 pt-20 md:px-7">
      {slow && <p className="text-quiet">{t(query.failureCount ? 'music.retrying' : 'common.loading')}</p>}
    </div>
  )
}

/** O alto da página, com a cor da capa descendo para o fundo. */
export function Hero({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <div
      className="px-4 pt-3 pb-6 md:px-7 md:pt-20"
      style={{
        background: `linear-gradient(${color ?? 'color-mix(in srgb, var(--color-music) 24%, var(--color-sidebar))'}, var(--color-bg))`,
      }}
    >
      {/* No computador a barra de cima já tem o "Voltar". */}
      <div className="mb-3 md:hidden">
        <BackButton />
      </div>
      {children}
    </div>
  )
}
