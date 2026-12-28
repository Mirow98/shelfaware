import * as Tabs from '@radix-ui/react-tabs'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Images, Info, Layers, Play, Sparkles, Trophy, Users, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAnimeEpisodes, type Identity, type TitleData, type TitleInfo } from '../../app/titleData'
import type { Title } from '../title'
import { Achievements, type Found } from './Achievements'
import { AnimeEpisodes } from './AnimeEpisodes'
import { AnimeGrid } from './AnimeGrid'
import { Cast } from './Cast'
import { Details } from './Details'
import { Episodes } from './Episodes'
import { EpisodeStills } from './EpisodeStills'
import { Franchise } from './Franchise'
import { Gallery } from './Gallery'
import { RelatedGrid } from './RelatedGrid'

type Tab = { id: string; label: string; icon: LucideIcon; content: ReactNode }

type Props = {
  info: TitleInfo
  title: Title | null
  identity: Identity
  trackTime: TitleData['track_time']
  achievements: Found | null
  accent: string
  /** As entradas do anime que o seletor já mostra. */
  grouped?: string[]
}

/** As abas do título. Só aparecem as que têm o que mostrar. */
export function TitleTabs({ info, title, identity, trackTime, achievements, accent, grouped }: Props) {
  const { media_type: media, media_id: mediaId } = identity
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { tab } = useSearch({ from: '/titulo/$media/$source/$id' })
  const tabs: Tab[] = []
  const anime = media === 'anime' && identity.source === 'mal'
  const episodes = useAnimeEpisodes(mediaId, i18n.language, anime).data
  // Só o que já foi visto: a galeria não conta o que falta.
  const stills = episodes ? [...episodes.episodes, ...episodes.specials].filter((one) => one.seen && one.image) : []
  const inSelector = new Set(grouped)
  const related = info.related.filter((one) => !(one.media_type === 'anime' && inSelector.has(one.media_id)))

  if (media === 'tv' && info.seasons.length > 0) {
    const content = (
      <Episodes identity={identity} title={title} seasons={info.seasons} upNext={info.up_next} trackTime={trackTime} />
    )
    tabs.push({ id: 'episodes', label: t('title.tab.episodes'), icon: Play, content })
  }
  if (media === 'anime' && identity.source === 'mal') {
    const content = <AnimeEpisodes key={mediaId} mediaId={mediaId} title={title} trackTime={trackTime} />
    tabs.push({ id: 'episodes', label: t('title.tab.episodes'), icon: Play, content })
  } else if (media === 'anime' && title) {
    // Um anime criado à mão só tem a contagem, e fora da biblioteca nada a marcar.
    tabs.push({ id: 'episodes', label: t('title.tab.episodes'), icon: Play, content: <AnimeGrid title={title} total={info.episodes} /> })
  }
  if (info.sequence || info.extras.length > 0) {
    tabs.push({
      id: 'sequence',
      label: t('title.tab.franchise'),
      icon: Layers,
      content: <Franchise sequence={info.sequence} extras={info.extras} current={mediaId} accent={accent} />,
    })
  }
  if (achievements) {
    const content = <Achievements achievements={achievements} accent={accent} />
    tabs.push({ id: 'achievements', label: t('title.tab.achievements'), icon: Trophy, content })
  }
  if (info.gallery || stills.length > 0) {
    const content = (
      <div className="flex flex-col gap-7">
        {stills.length > 0 && <EpisodeStills key={mediaId} mediaId={mediaId} episodes={stills} />}
        {info.gallery && (
          <Gallery gallery={info.gallery} name={info.title} picturesTitle={stills.length > 0 ? t('title.gallery.covers') : undefined} />
        )}
      </div>
    )
    tabs.push({ id: 'gallery', label: t('title.tab.gallery'), icon: Images, content })
  }
  if (info.cast.length > 0) {
    tabs.push({ id: 'cast', label: t('title.tab.cast'), icon: Users, content: <Cast cast={info.cast} source={info.cast_source} media={media} /> })
  }
  if (info.similar.length > 0 || related.length > 0) {
    tabs.push({
      id: 'similar',
      label: t('title.tab.similar'),
      icon: Sparkles,
      content: (
        <div className="flex flex-col gap-8">
          {related.length > 0 && (
            <section aria-labelledby="related" className="flex flex-col gap-4">
              <h2 id="related" className="text-lg font-bold">
                {t('title.related')}
              </h2>
              <RelatedGrid items={related} />
            </section>
          )}
          {info.similar.length > 0 && <RelatedGrid items={info.similar} />}
        </div>
      ),
    })
  }
  tabs.push({ id: 'details', label: t('title.tab.details'), icon: Info, content: <Details media={media} info={info} title={title} /> })

  const current = tabs.some((one) => one.id === tab) ? tab! : tabs[0].id

  return (
    <Tabs.Root
      value={current}
      // No endereço: voltar de um título parecido cai na mesma aba.
      onValueChange={(next) =>
        void navigate({ to: '.', search: (before) => ({ ...before, tab: next }), replace: true, resetScroll: false })
      }
    >
      <Tabs.List className="flex overflow-x-auto border-b border-board">
        {tabs.map(({ id, label, icon: Icon }) => (
          <Tabs.Trigger
            key={id}
            value={id}
            className="flex h-12 flex-none items-center gap-2 border-b-3 border-transparent px-3 font-semibold text-quiet data-[state=active]:border-ink data-[state=active]:text-ink md:px-4"
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {tabs.map(({ id, content }) => (
        <Tabs.Content key={id} value={id} className="pt-5">
          {content}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  )
}
