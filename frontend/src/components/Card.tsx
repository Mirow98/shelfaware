import { Heart, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CardActions } from './card/CardActions'
import { CoverLink } from './CoverLink'
import { MediaIcon } from './icons'
import { mediaColor } from './media'
import { Poster } from './Poster'
import { detailText, face, formatScore, type Title } from './title'
import { StatusIcon } from './title/StatusIcon'

/** Altura da frente da tábua, com a etiqueta da cor da mídia. A tábua em si é
    desenhada pela estante, de ponta a ponta. */
export function Board({ color, progress }: { color?: string; progress?: Progress | null }) {
  return (
    <div className="h-3.5 px-[9px]">
      {progress ? (
        <div
          role="img"
          aria-label={progress.label}
          className="relative top-[5px] mx-3 h-1 overflow-hidden rounded-full bg-black/60"
        >
          <div className="h-full" style={{ width: `${progress.ratio * 100}%`, background: color }} />
        </div>
      ) : (
        // null: aqui a barra é de progresso e não há o que medir.
        progress === undefined &&
        color && <div className="relative top-[5px] mx-3 h-1 rounded-full" style={{ background: color }} />
      )}
    </div>
  )
}

type Progress = { ratio: number; label: string }

type Props = {
  title: Title
  /** A linha sob o nome; sem ela, o status ou o que foi feito. */
  line?: string
  /** Uma barra na tábua no lugar da etiqueta da mídia; null é nenhuma das duas. */
  progress?: Progress | null
}

export function Card({ title, line, progress }: Props) {
  const { t, i18n } = useTranslation()
  // O que se vê é do anime; os botões recebem o título como ele é.
  const shown = face(title)
  const score = shown.score === null ? null : formatScore(shown.score, i18n.language)
  // Sem nota dada, a média do que há embaixo, com a estrela vazada.
  const average = score === null && shown.average ? formatScore(shown.average.score, i18n.language) : null
  const text = line ?? detailText(title, t)

  // relative: os textos para leitor de tela são absolutos e, sem isto,
  // escapam de uma fileira que rola e alargam a página.
  return (
    <article className="group relative min-w-0">
      <div className="px-[9px]">
        {/* A capa sobe sozinha: os vizinhos não se mexem. */}
        <div className="relative transition-transform group-hover:-translate-y-1.5 group-has-[:focus-visible]:-translate-y-1.5">
          <CoverLink item={shown} className="block rounded-t">
            <Poster title={shown} />
          </CoverLink>
          <CardActions title={title} />
        </div>
      </div>
      <Board color={mediaColor(title.media_type)} progress={progress} />
      <div className="px-[9px] pt-2.5">
        <p className="truncate text-sm leading-5 font-semibold" title={shown.title}>
          {shown.title}
        </p>
        {title.english && (
          <p className="truncate text-[13px] leading-[18px] text-soft" title={title.english}>
            {title.english}
          </p>
        )}
        <div className="mt-[3px] flex items-center gap-1.5 text-[13px] leading-[18px] text-quiet">
          <MediaIcon type={title.media_type} size={14} className="flex-none" />
          <span className="sr-only">{t(`mediaOne.${title.media_type}`)}</span>
          {/* A linha nem sempre diz o status; quando diz, o desenho dele vem junto. */}
          {text.startsWith(t(`status.${title.status}`, { context: title.media_type })) && <StatusIcon status={title.status} size={13} />}
          <span className="min-w-0 flex-1 truncate" title={line}>
            {text}
          </span>
          {title.group && <span className="sr-only">{t('card.entries', { count: title.group.entries })}</span>}
          {shown.favorite && (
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
          {average !== null && (
            <span className="flex flex-none items-center gap-[3px] text-soft" title={t('average.title')}>
              <Star size={13} aria-hidden="true" />
              <span className="sr-only">{t('average.card', { score: average })}</span>
              <span aria-hidden="true">{average}</span>
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
