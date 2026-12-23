import { Heart, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { yamtrackUrl } from '../app/yamtrack'
import { CardActions } from './card/CardActions'
import { MediaIcon } from './icons'
import { mediaColor } from './media'
import { Poster } from './Poster'
import { detailText, type Title } from './title'

/** Altura da frente da tábua, com a etiqueta da cor da mídia. A tábua em si é
    desenhada pela estante, de ponta a ponta. */
export function Board({ color }: { color?: string }) {
  return (
    <div className="h-3.5 px-[9px]">
      {color && <div className="relative top-[5px] mx-3 h-1 rounded-full" style={{ background: color }} />}
    </div>
  )
}

export function Card({ title }: { title: Title }) {
  const { t, i18n } = useTranslation()
  const score =
    title.score === null
      ? null
      : new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
          title.score,
        )

  // relative: os textos para leitor de tela são absolutos e, sem isto,
  // escapam de uma fileira que rola e alargam a página.
  return (
    <article className="group relative min-w-0">
      <div className="px-[9px]">
        {/* A capa sobe sozinha: os vizinhos não se mexem. */}
        <div className="relative transition-transform group-hover:-translate-y-1.5 group-has-[:focus-visible]:-translate-y-1.5">
          {/* Até a página do título existir (fatia 3), abre a do Yamtrack. */}
          <a href={yamtrackUrl(title.yamtrack_url)} aria-label={title.title} className="block rounded-t">
            <Poster title={title} />
          </a>
          <CardActions title={title} />
        </div>
      </div>
      <Board color={mediaColor(title.media_type)} />
      <div className="px-[9px] pt-2.5">
        <p className="truncate text-sm leading-5 font-semibold" title={title.title}>
          {title.title}
        </p>
        <div className="mt-[3px] flex items-center gap-1.5 text-[13px] leading-[18px] text-quiet">
          <MediaIcon type={title.media_type} size={14} className="flex-none" />
          <span className="sr-only">{t(`mediaOne.${title.media_type}`)}</span>
          <span className="min-w-0 flex-1 truncate">{detailText(title, t)}</span>
          {title.favorite && (
            <span className="flex flex-none text-ink">
              <Heart size={13} fill="currentColor" aria-hidden="true" />
              <span className="sr-only">{t('card.favorite')}</span>
            </span>
          )}
          {score !== null && (
            <span className="flex flex-none items-center gap-[3px] font-semibold text-ink">
              <Star size={13} fill="currentColor" aria-hidden="true" />
              <span className="sr-only">{t('card.score', { score })}</span>
              <span aria-hidden="true">{score}</span>
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
