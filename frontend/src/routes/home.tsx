import { Library } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLibrary } from '../app/library'
import { useMedia } from '../app/media'
import { useMe } from '../app/session'
import { Shelf } from '../components/shelf/Shelf'

export function Home() {
  return <ProvisionalLibraryShelf />
}

// PROVISÓRIO (spec 0001): existe para a estante ser julgada em uso, com a
// biblioteca real. Sai na fatia 4, quando entram as seções do Início.
function ProvisionalLibraryShelf() {
  const { t } = useTranslation()
  const me = useMe()
  const { media: chosen } = useMedia()
  const [own, setOwn] = useState('all')
  // A mídia do topo manda; o menu da estante só vale quando o topo é "Todas".
  const media = chosen === 'all' ? own : chosen
  const library = useLibrary(media)
  const types = library.data?.media_types ?? me.media_types

  return (
    <Shelf
      label={t('shelf.library')}
      icon={<Library size={20} aria-hidden="true" />}
      titles={library.data?.results}
      failed={library.isError}
      onRetry={() => void library.refetch()}
      menu={
        chosen === 'all' && types.length > 1
          ? { options: ['all', ...types], value: own, onChange: setOwn }
          : undefined
      }
    />
  )
}
