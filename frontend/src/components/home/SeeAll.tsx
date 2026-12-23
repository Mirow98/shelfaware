import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useMedia } from '../../app/media'
import type { LibrarySearch } from '../../routes/library-search'

/** Leva à Biblioteca com o mesmo recorte, quando a estante não comporta tudo. */
export function SeeAll({ media, count, search }: { media: string; count: number; search: LibrarySearch }) {
  const { t } = useTranslation()
  const { setMedia } = useMedia()
  return (
    <Link
      to="/biblioteca"
      search={search}
      // A Biblioteca segue a mídia do topo: leva junto a escolhida nesta estante.
      onClick={() => setMedia(media)}
      aria-label={t('home.seeAll', { count })}
      className="flex h-10 flex-none items-center gap-1.5 rounded-lg pr-1 pl-2 text-sm font-semibold text-soft hover:bg-control md:pr-2.5 md:pl-3.5"
    >
      {/* No celular não cabe ao lado do nome. */}
      <span className="max-md:hidden">{t('home.seeAll', { count })}</span>
      <span className="md:hidden">{t('home.seeAllShort')}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </Link>
  )
}
