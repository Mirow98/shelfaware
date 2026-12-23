import { useTranslation } from 'react-i18next'

export function Home() {
  const { t } = useTranslation()
  return <h1 className="p-6 text-2xl font-bold">{t('nav.home')}</h1>
}
