import { useTranslation } from 'react-i18next'
import type { Dashboard } from '../../app/dashboard'
import { mediaColor } from '../media'
import { genreName } from './genreNames'
import { byMedia } from './numbers'
import { Panel } from './Panel'

/** Quantos títulos do período têm cada gênero, por mídia. */
export function Genres({ genres, missing }: { genres: Dashboard['genres']; missing: number }) {
  const { t, i18n } = useTranslation()
  if (!genres.length && !missing) return null

  return (
    <Panel title={t('dashboard.genres')}>
      <div className="mt-3.5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-8 gap-y-6">
        {byMedia(genres).map(({ media_type, genres }) => (
          <div key={media_type} className="max-w-md min-w-0">
            <h3 className="mb-2 flex items-center gap-2 text-[15px] font-bold">
              <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: mediaColor(media_type) }} />
              {t(`media.${media_type}`)}
            </h3>
            <ul>
              {genres.map((genre) => (
                <li key={genre.name} className="py-1">
                  <div className="flex justify-between gap-2 text-[13px]">
                    <span>{genreName(genre.name, i18n.language)}</span>
                    <span className="text-soft tabular-nums">{genre.count}</span>
                  </div>
                  <div aria-hidden="true" className="mt-0.5 h-2">
                    <div
                      className="h-full rounded-r"
                      style={{ width: `${(genre.count / genres[0].count) * 100}%`, background: mediaColor(media_type) }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {genres.length > 0 && <p className="mt-3.5 text-[13px] text-quiet">{t('dashboard.genresNote')}</p>}
      {missing > 0 && <p className="mt-1 text-[13px] text-quiet">{t('dashboard.genresMissing', { count: missing })}</p>}
    </Panel>
  )
}
