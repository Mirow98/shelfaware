import { useNavigate, useSearch } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MUSIC, useMedia } from '../app/media'
import { OnlineResults } from '../components/catalogue/OnlineResults'
import { LibraryShelves } from '../components/LibraryShelves'
import { MusicLibrary } from '../components/music/MusicLibrary'
import { Chip } from '../components/ui/chip'
import { parseLibrarySearch, type LibrarySearch } from './library-search'

const TYPING = 250

export function Library() {
  const { t } = useTranslation()
  const { media, chosen } = useMedia()
  const music = chosen === MUSIC
  const navigate = useNavigate()
  const search = parseLibrarySearch(useSearch({ strict: false }))
  const online = !!search.online
  const update = (change: Partial<LibrarySearch>) =>
    void navigate({
      to: '/biblioteca',
      search: (previous) => ({ ...previous, focus: undefined, ...change }),
      replace: true,
    })

  // O campo é dono do texto enquanto se digita; `written` é o que ele pôs no endereço.
  const [typed, setTyped] = useState(search.q ?? '')
  const written = useRef(search.q ?? '')
  const write = (change: Partial<LibrarySearch>) => {
    written.current = typed
    update({ q: typed || undefined, ...change })
  }
  useEffect(() => {
    // O endereço mudou por fora (link do menu, por exemplo): o campo acompanha.
    const q = search.q ?? ''
    if (q === written.current) return
    written.current = q
    setTyped(q)
  }, [search.q])
  useEffect(() => {
    // No catálogo online só se busca ao enviar, para não consultar o provedor a cada letra.
    if (online || typed === written.current) return
    const timer = setTimeout(() => write({}), TYPING)
    return () => clearTimeout(timer)
  }, [typed, search.q, online]) // eslint-disable-line react-hooks/exhaustive-deps

  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!search.focus) return
    field.current?.focus()
    update({})
  }, [search.focus]) // eslint-disable-line react-hooks/exhaustive-deps

  const clear = () => {
    written.current = ''
    setTyped('')
    update({
      q: undefined,
      status: undefined,
      min: undefined,
      unrated: undefined,
      fav: undefined,
      scored: undefined,
      steam: undefined,
      tags: undefined,
      genres: undefined,
      from: undefined,
      to: undefined,
      studios: undefined,
      developers: undefined,
      publishers: undefined,
      platforms: undefined,
      played: undefined,
    })
  }

  const label = t(online ? 'online.search' : music ? 'music.search' : 'library.search')
  const input = (
    <form
      role="search"
      className="flex min-w-0 flex-1 gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        write({})
      }}
    >
      <label className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-lg bg-panel px-4 focus-within:outline-2 focus-within:outline-ink">
        <Search size={18} aria-hidden="true" className="flex-none text-quiet" />
        <span className="sr-only">{label}</span>
        <input
          ref={field}
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={label}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-quiet"
        />
      </label>
      {online && (
        <button type="submit" className="h-11 flex-none rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar">
          {t('online.submit')}
        </button>
      )}
    </form>
  )

  return (
    <div className="flex flex-col gap-4 px-3 py-4 md:px-7">
      <div role="group" aria-label={t('online.where')} className="flex gap-2">
        <Chip on={!online} onClick={() => write({ online: undefined })}>
          {t('online.mine')}
        </Chip>
        <Chip on={online} onClick={() => write({ online: true })}>
          {t('online.catalogue')}
        </Chip>
      </div>

      {online ? (
        <>
          <div className="flex gap-2">{input}</div>
          <OnlineResults media={chosen} type={search.type} query={search.q ?? ''} onType={(type) => update({ type })} />
        </>
      ) : music ? (
        <MusicLibrary search={search} update={update} onClear={clear} field={input} />
      ) : (
        <LibraryShelves media={media} search={search} update={update} onClear={clear} field={input} />
      )}
    </div>
  )
}
