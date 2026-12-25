import { Building2, Gamepad2, Heart, Shapes, Star, Tag } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useFacets } from '../app/library'
import { fold } from '../app/text'
import { MIN_SCORES, STATUSES, type LibrarySearch } from '../routes/library-search'
import { genreName } from './dashboard/genreNames'
import { Chip } from './ui/chip'
import { MultiChoice } from './ui/MultiChoice'
import { StatusIcon } from './title/StatusIcon'
import { YearRange } from './YearRange'

/** Mais que isto empurra o resto do painel para baixo. */
const MOST_CHIPS = 4

const COMPANIES = ['studios', 'developers', 'publishers'] as const

type Props = {
  id: string
  /** A mídia do topo: dá nome aos status; em "Todas" o nome é geral. */
  media: string
  search: LibrarySearch
  tags: string[]
  onChange: (change: Partial<LibrarySearch>) => void
}

export function FilterPanel({ id, media, search, tags, onChange }: Props) {
  const { t, i18n } = useTranslation()
  const facets = useFacets(media).data

  const toggle = <T,>(current: T[] | undefined, value: T): T[] | undefined => {
    const next = current?.includes(value) ? current.filter((item) => item !== value) : [...(current ?? []), value]
    return next.length ? next : undefined
  }

  // Fontes diferentes dão nomes diferentes que se traduzem igual: uma opção só.
  const genres = new Map<string, string[]>()
  for (const raw of new Set([...(facets?.genres ?? []), ...(search.genres ?? [])])) {
    const label = genreName(raw, i18n.language)
    genres.set(label, [...(genres.get(label) ?? []), raw])
  }
  const genreOptions = [...genres]
    .map(([label, raws]) => ({ key: label, label, chosen: raws.some((raw) => search.genres?.includes(raw)) }))
    .sort((a, b) => a.label.localeCompare(b.label, i18n.language))
  const toggleGenre = (label: string) => {
    const raws = genres.get(label) ?? []
    const rest = (search.genres ?? []).filter((raw) => !raws.includes(raw))
    const next = rest.length < (search.genres?.length ?? 0) ? rest : [...rest, ...raws]
    onChange({ genres: next.length ? next : undefined })
  }

  // O que está no endereço continua aparecendo, para poder tirar.
  const names = (found: string[] | undefined, chosen: string[] | undefined) =>
    [...new Set([...(found ?? []), ...(chosen ?? [])])].map((name) => ({ key: name, label: name, chosen: !!chosen?.includes(name) }))
  const games = media === 'all' || media === 'game'
  // Cada fonte escreve o nome de um jeito, e o servidor não diferencia: uma opção só.
  const companies = COMPANIES.map((kind) => {
    const chosen = search[kind] ?? []
    const byKey = new Map<string, string>()
    for (const name of [...(facets?.[kind] ?? []), ...chosen]) if (!byKey.has(fold(name))) byKey.set(fold(name), name)
    const picked = new Set(chosen.map(fold))
    return {
      kind,
      options: [...byKey].map(([key, label]) => ({ key, label, chosen: picked.has(key) })),
      toggle: (key: string) => {
        const rest = chosen.filter((name) => fold(name) !== key)
        const next = rest.length < chosen.length ? rest : [...chosen, byKey.get(key)!]
        onChange({ [kind]: next.length ? next : undefined })
      },
    }
  }).filter(({ options }) => options.length > 0)
  const platforms = names(games ? facets?.platforms : [], search.platforms)
  const played = names(games ? facets?.played_on : [], search.played)
  const dated = !!(facets?.first_year || search.from || search.to)
  const onSteam = !!search.steam || (games && !!facets?.steam)

  return (
    <div id={id} className="flex flex-col gap-5 rounded-xl bg-panel p-4 md:p-5">
      <Group label={t('library.tags')}>
        {tags.length === 0 ? (
          <p className="text-sm text-quiet">{t('library.noTags')}</p>
        ) : (
          <MultiChoice
            most={MOST_CHIPS}
            label={t('library.tags')}
            button={t('choice.tags')}
            icon={<Tag size={15} aria-hidden="true" />}
            // Uma tag no endereço que já não existe continua podendo ser tirada.
            options={[...new Set([...tags, ...(search.tags ?? [])])].map((tag) => ({ key: tag, label: tag, chosen: !!search.tags?.includes(tag) }))}
            onToggle={(tag) => onChange({ tags: toggle(search.tags, tag) })}
          />
        )}
      </Group>
      {genreOptions.length > 0 && (
        <Group label={t('library.genre')}>
          <MultiChoice
            most={MOST_CHIPS}
            label={t('library.genre')}
            button={t('choice.genres')}
            icon={<Shapes size={15} aria-hidden="true" />}
            options={genreOptions}
            onToggle={toggleGenre}
          />
        </Group>
      )}
      {dated && (
        <Group label={t('library.year')}>
          <YearRange from={search.from} to={search.to} first={facets?.first_year} last={facets?.last_year} onChange={onChange} />
        </Group>
      )}
      {companies.length > 0 && (
        <div className="flex flex-wrap items-start gap-x-10 gap-y-5">
          {companies.map(({ kind, options, toggle }) => (
            <Group key={kind} label={t(`library.${kind}`)}>
              <MultiChoice
                most={MOST_CHIPS}
                label={t(`library.${kind}`)}
                button={t(`choice.${kind}`)}
                icon={<Building2 size={15} aria-hidden="true" />}
                options={options}
                onToggle={toggle}
              />
            </Group>
          ))}
        </div>
      )}
      {(platforms.length > 0 || played.length > 0) && (
        <div className="flex flex-wrap items-start gap-x-10 gap-y-5">
          {platforms.length > 0 && (
            <Group label={t('library.platform')}>
              <MultiChoice
                most={MOST_CHIPS}
                label={t('library.platform')}
                button={t('choice.platforms')}
                icon={<Gamepad2 size={15} aria-hidden="true" />}
                options={platforms}
                onToggle={(name) => onChange({ platforms: toggle(search.platforms, name) })}
              />
            </Group>
          )}
          {played.length > 0 && (
            <Group label={t('library.playedOn')}>
              <MultiChoice
                most={MOST_CHIPS}
                label={t('library.playedOn')}
                button={t('choice.platforms')}
                icon={<Gamepad2 size={15} aria-hidden="true" />}
                options={played}
                onToggle={(name) => onChange({ played: toggle(search.played, name) })}
              />
            </Group>
          )}
        </div>
      )}
      <Group label={t('library.status')}>
        {STATUSES.map((status) => (
          <Chip
            key={status}
            on={!!search.status?.includes(status)}
            onClick={() => onChange({ status: toggle(search.status, status) })}
          >
            <StatusIcon status={status} size={15} />
            {t(`status.${status}`, { context: media })}
          </Chip>
        ))}
      </Group>
      <div className="flex flex-wrap gap-x-10 gap-y-5">
        <Group label={t('library.minScore')}>
          <Chip on={search.min === undefined} onClick={() => onChange({ min: undefined })}>
            {t('library.anyScore')}
          </Chip>
          {MIN_SCORES.map((score) => (
            <Chip key={score} on={search.min === score} onClick={() => onChange({ min: score, unrated: undefined })}>
              <Star size={14} aria-hidden="true" />
              {t('library.orMore', { score })}
            </Chip>
          ))}
        </Group>
        <Group label={t('library.only')}>
          <Chip on={!!search.fav} onClick={() => onChange({ fav: !search.fav || undefined })}>
            <Heart size={15} aria-hidden="true" />
            {t('library.favorites')}
          </Chip>
          <Chip
            on={!!search.unrated}
            onClick={() => onChange({ unrated: !search.unrated || undefined, min: undefined })}
          >
            {t('library.unrated')}
          </Chip>
          {onSteam && (
            <Chip on={!!search.steam} onClick={() => onChange({ steam: !search.steam || undefined })}>
              <Gamepad2 size={15} aria-hidden="true" />
              {t('library.onSteam')}
            </Chip>
          )}
        </Group>
      </div>
    </div>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-sm font-semibold">{label}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}
