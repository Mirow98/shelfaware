// As imagens dos episódios que a pessoa já viu, na galeria de um anime: nada que
// revele o que falta (spec 0032). Cada uma leva à página do episódio.
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AnimeEpisode } from '../../app/titleData'

const STEP = 48

export function EpisodeStills({ mediaId, episodes }: { mediaId: string; episodes: AnimeEpisode[] }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(STEP)

  return (
    <section aria-labelledby="stills" className="flex flex-col gap-3">
      <h2 id="stills" className="text-lg font-bold">
        {t('title.gallery.fromEpisodes')}
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 md:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
        {episodes.slice(0, shown).map((episode) => (
          <li key={episode.code}>
            <Link
              to="/titulo/$media/$source/$id/episodio/$code"
              params={{ media: 'anime', source: 'mal', id: mediaId, code: episode.code }}
              className="group block"
            >
              <img
                src={episode.image!}
                alt=""
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="aspect-video w-full rounded-lg bg-panel object-cover group-hover:brightness-110"
              />
              <span className="mt-1 block truncate text-sm group-hover:underline">
                <span className="mr-1.5 text-quiet">{episode.number}</span>
                {episode.title || t('episode.number', { n: episode.number })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {episodes.length > shown && (
        <button type="button" onClick={() => setShown(shown + STEP)} className="h-11 self-start rounded-lg bg-control px-4 text-sm font-semibold hover:bg-selected">
          {t('library.more')}
        </button>
      )}
    </section>
  )
}
