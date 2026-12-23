// Antes de tirar um título da biblioteca: não há como desfazer.
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from './ui/confirm'

type Props = { title: string; open: boolean; onConfirm: () => void; onClose: () => void }

export function RemoveConfirm({ title, ...props }: Props) {
  const { t } = useTranslation()
  return (
    <ConfirmDialog
      {...props}
      title={t('remove.ask', { title })}
      description={t('remove.help')}
      confirm={t('remove.confirm')}
      cancel={t('common.cancel')}
      closeLabel={t('common.close')}
    />
  )
}
