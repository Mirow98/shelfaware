// O que o título é: nome, ficha, notas, etiquetas e sinopse.
import { Link } from '@tanstack/react-router'
import { CalendarDays, Check, Clock, Gamepad2, Globe, Layers, Minus, Monitor, Plus, Star, Tag, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDay, formatNumber, formatRelease, isFuture, toDay } from '../../app/format'
import { formatMinutes } from '../../app/record'
import type { TitleInfo } from '../../app/titleData'
import { formatScore, stepScore, type Title } from '../title'
import { useTitleSave } from './useTitleSave'

// O nome completo dos provedores não cabe na caixa da nota.
const SOURCES: Record<string, string> = { tmdb: 'TMDB', mal: 'MyAnimeList', igdb: 'IGDB' }

export function Facts({ media, info, withYear = true }: { media: string; info: TitleInfo; withYear?: boolean }) {
  const { t } = useTranslation()
  const year = withYear ? info.release_date?.slice(0, 4) : null
  const { platforms } = info
  const shown = platforms.slice(0, 3).join(', ')
  const facts: [LucideIcon, string | null | undefined][] = [
    [CalendarDays, year && media === 'tv' ? t('title.onAirSince', { year }) : year],
    [Layers, media === 'tv' && info.seasons.length > 0 ? t('title.seasons', { count: info.seasons.filter((one) => one.number).length }) : null],
    [Layers, media === 'anime' && info.episodes ? t('title.episodes', { count: info.episodes }) : null],
    [
      Clock,
      !info.runtime_minutes
        ? null
        : media === 'movie'
          ? formatMinutes(info.runtime_minutes, t)
          : t('title.perEpisode', { time: formatMinutes(info.runtime_minutes, t) }),
    ],
    [Monitor, platforms.length > 3 ? `${shown} +${platforms.length - 3}` : shown],
    [Gamepad2, media === 'game' ? info.format : null],
    [Globe, info.languages[0]],
  ]

  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
      {facts
        .filter(([, text]) => text)
        .map(([Icon, text]) => (
          <li key={text} className="flex items-center gap-2">
            <Icon size={17} aria-hidden="true" className="flex-none" />
            {text}
          </li>
        ))}
    </ul>
  )
}

const BOX = 'flex items-center gap-3 rounded-lg bg-black/30 px-4 py-2.5'

export function Scores({ source, title, info }: { source: string; title: Title | null; info?: TitleInfo }) {
  const { t, i18n } = useTranslation()
  return (
    <div className="flex flex-wrap gap-2.5">
      {info?.score != null && (
        <div className={BOX}>
          <Globe size={20} aria-hidden="true" />
          <p>
            <span className="block text-xl font-bold">{formatScore(info.score, i18n.language)}</span>
            <span className="block text-xs text-soft">
              {SOURCES[source] ?? info.source_name}
              {info.score_count != null && `, ${t('title.votes', { n: formatNumber(info.score_count, i18n.language) })}`}
            </span>
          </p>
        </div>
      )}
      {title && <OwnScore title={title} />}
    </div>
  )
}

/** Sem nota ainda, os botões partem daqui. */
const START = 7
const STEP = 'grid size-9 flex-none place-items-center rounded-lg bg-white/10 hover:bg-white/20'

/** A nota da pessoa: − e + mexem num rascunho, o ✓ aparece para gravar. */
function OwnScore({ title }: { title: Title }) {
  const { t, i18n } = useTranslation()
  const { save } = useTitleSave(title)
  const [draft, setDraft] = useState<number | null>(null)
  // Uma gravação feita em outro lugar não deixa um rascunho velho na tela.
  const [seen, setSeen] = useState(title.score)
  if (seen !== title.score) {
    setSeen(title.score)
    setDraft(null)
  }
  const value = draft ?? title.score
  const changed = draft !== null && draft !== title.score
  const step = (by: 1 | -1) => setDraft(value === null ? START : stepScore(value, by))

  return (
    <div role="group" aria-label={t('card.scoreLabel')} className={BOX}>
      <Star size={20} aria-hidden="true" fill={title.score === null ? 'none' : 'currentColor'} />
      <p aria-live="polite" className="min-w-14">
        <span className="block text-xl font-bold tabular-nums">{value === null ? '–' : formatScore(value, i18n.language)}</span>
        <span className="block text-xs text-soft">{t(value === null ? 'library.unrated' : 'title.yourScore')}</span>
      </p>
      <button type="button" aria-label={t('card.lower')} onClick={() => step(-1)} className={STEP}>
        <Minus size={17} aria-hidden="true" />
      </button>
      <button type="button" aria-label={t('card.raise')} onClick={() => step(1)} className={STEP}>
        <Plus size={17} aria-hidden="true" />
      </button>
      {changed && (
        <button type="button" aria-label={t('card.saveScore')} onClick={() => save({ score: draft }, t('card.scoreSaved'))} className={STEP}>
          <Check size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

// No toque, do tamanho dos outros alvos.
const CHIP = 'flex h-11 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium md:h-8'

export function Chips({ title, info }: { title: Title | null; info?: TitleInfo }) {
  const { t } = useTranslation()
  const plain = info?.genres ?? []
  const tags = title?.tags ?? []
  if (!plain.length && !tags.length) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {plain.map((name) => (
        <li key={name} className={`${CHIP} bg-white/10`}>
          {name}
        </li>
      ))}
      {tags.map((tag) => (
        <li key={`tag:${tag}`}>
          <Link
            to="/biblioteca"
            search={{ tags: [tag] }}
            aria-label={t('title.filterByTag', { tag })}
            className={`${CHIP} border border-white/40 hover:bg-white/10`}
          >
            <Tag size={14} aria-hidden="true" />
            {tag}
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Curta no topo, para a capa não sobrar; inteira a um toque. */
export function Synopsis({ text }: { text: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // Sem medir a tela: pelo tamanho dá para saber se passa de quatro linhas.
  const long = text.length > 260
  return (
    <div className="max-w-prose">
      <p className={`whitespace-pre-line ${long && !open ? 'line-clamp-4' : ''}`}>{text}</p>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="h-11 text-sm font-semibold underline">
          {t(open ? 'title.less' : 'title.more')}
        </button>
      )}
    </div>
  )
}

type Line = { icon: LucideIcon; label: string; value: string }

/** O que interessa agora: o próximo episódio, a continuação, a última sessão. */
export function Highlights({ title, info, session }: { title: Title | null; info: TitleInfo; session?: { date: string; minutes: number } | null }) {
  const { t, i18n } = useTranslation()
  const lines: Line[] = []
  // "Sexta-feira, 8 de janeiro", com o ano quando não é este.
  const long = (day: string) => {
    const date = toDay(day)
    return new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
    }).format(date)
  }
  const code = (season: number, episode: number) => t('title.code', { season, episode })

  const next = info.up_next
  if (title && next?.released) {
    const value = [code(next.season, next.episode), next.title].filter(Boolean).join(', ')
    lines.push({ icon: Layers, label: t(next.seen ? 'title.nextRewatch' : 'title.nextEpisode'), value })
  }
  const airing = info.next_airing
  if (airing?.air_date) {
    lines.push({
      icon: CalendarDays,
      label: t('title.nextAiring'),
      value: `${code(airing.season, airing.episode)}, ${long(airing.air_date)}`,
    })
  }
  if (session) {
    lines.push({
      icon: Clock,
      label: t('title.lastSession'),
      value: `${formatDay(session.date, i18n.language)}, ${formatMinutes(session.minutes, t)}`,
    })
  }
  const part = info.next_part
  if (part) {
    lines.push({ icon: Layers, label: t('title.continuesIn'), value: part.title })
    if (part.release_date && isFuture(part.release_date)) {
      const yearOnly = formatRelease(part.release_date, i18n.language).length === 4
      lines.push({
        icon: CalendarDays,
        label: t('title.releases'),
        value: yearOnly ? part.release_date.slice(0, 4) : long(part.release_date),
      })
    }
  }

  if (!lines.length) return null
  return (
    <dl className="flex flex-col gap-2 rounded-lg bg-black/30 px-4 py-3 text-[15px]">
      {lines.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex flex-wrap items-center gap-x-2.5">
          <Icon size={17} aria-hidden="true" className="flex-none" />
          <dt className="text-soft">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
