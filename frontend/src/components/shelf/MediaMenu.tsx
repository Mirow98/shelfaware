import { LayoutGrid } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MediaIcon } from '../icons'

export type Menu = { options: string[]; value: string; onChange: (value: string) => void }

/** Troca a mídia só desta estante: em coluna no computador, em linha no celular. */
export function MediaMenu({ menu, inline }: { menu: Menu; inline: boolean }) {
  const { t } = useTranslation()
  return (
    <div
      role="group"
      aria-label={t('shelf.menu')}
      className={inline ? 'flex gap-1 overflow-x-auto p-1' : 'flex w-[104px] flex-none flex-col gap-1 pt-4'}
    >
      {menu.options.map((type) => {
        const full = t(type === 'all' ? 'media.allShort' : `media.${type}`)
        // A coluna é estreita: este nome não cabe inteiro.
        const name = type === 'boardgame' ? t('media.boardgameShort') : full
        return (
          <button
            key={type}
            type="button"
            aria-pressed={menu.value === type}
            title={full}
            aria-label={full}
            onClick={() => menu.onChange(type)}
            className="flex h-11 flex-none items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-soft hover:bg-control aria-pressed:bg-ink aria-pressed:text-sidebar"
          >
            {type === 'all' ? (
              <LayoutGrid size={17} aria-hidden="true" className="flex-none" />
            ) : (
              <MediaIcon type={type} size={17} className="flex-none" />
            )}
            <span className="truncate">{name}</span>
          </button>
        )
      })}
    </div>
  )
}
