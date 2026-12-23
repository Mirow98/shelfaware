import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LoginScreen } from '../routes/login'
import { MeContext, useMeQuery } from './session'

/** Nada do app aparece sem sessão. */
export function SessionGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const me = useMeQuery()

  if (me.isPending) {
    return <p className="p-6 text-quiet">{t('common.loading')}</p>
  }
  if (me.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6">
        <p>{t('login.server')}</p>
        <button onClick={() => me.refetch()} className="h-11 rounded-lg bg-control px-4 font-semibold">
          {t('common.retry')}
        </button>
      </div>
    )
  }
  if (!me.data) return <LoginScreen />
  return <MeContext value={me.data}>{children}</MeContext>
}
