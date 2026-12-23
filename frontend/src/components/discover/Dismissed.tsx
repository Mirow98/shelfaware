// "Fora das sugestões": o que a pessoa pediu para não ver mais, e como voltar atrás.
import { Ban } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { keyOf, type Answers, type Dismissed as Title } from '../../app/discover'
import { DialogPanel, DialogRoot, DialogTrigger } from '../ui/dialog'
import { MediaIcon } from '../icons'

export function Dismissed({ titles, answers }: { titles: Title[]; answers: Answers }) {
  const { t } = useTranslation()

  return (
    <DialogRoot>
      <DialogTrigger className="flex h-11 flex-none items-center gap-2 rounded-full pr-3.5 pl-3 text-sm font-semibold text-soft hover:bg-control md:h-9">
        <Ban size={16} aria-hidden="true" />
        {t('discover.dismissed', { n: titles.length })}
      </DialogTrigger>
      <DialogPanel title={t('discover.dismissedTitle')} description={t('discover.dismissedHelp')} closeLabel={t('common.close')}>
        {titles.length ? (
          <ul className="flex flex-col gap-1">
            {titles.map((title) => (
              <li key={keyOf(title)} className="flex min-h-11 items-center gap-3">
                <MediaIcon type={title.media_type} size={16} className="flex-none text-quiet" />
                <span className="min-w-0 flex-1 text-sm break-words">{title.title}</span>
                <button
                  type="button"
                  aria-label={t('discover.bringBackOf', { title: title.title })}
                  onClick={() => void answers.bringBack(title)}
                  className="h-11 flex-none rounded-full bg-control px-3 text-[13px] font-semibold hover:bg-selected md:h-9"
                >
                  {t('discover.bringBack')}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-soft">{t('discover.noDismissed')}</p>
        )}
      </DialogPanel>
    </DialogRoot>
  )
}
