import type { TFunction } from 'i18next'
import type { ContinueTitle } from '../../app/home'
import { episodeText } from '../title'

/** O que o card diz: o que vem a seguir ou, sem saber, até onde se foi. */
export function continueLine(title: ContinueTitle, t: TFunction): string {
  const status = t(`status.${title.status}`, { context: title.media_type })
  const what = stepText(title, t)
  if (title.status !== 'Paused') return what ?? status
  return what ? t('home.paused', { status, what }) : status
}

function stepText(title: ContinueTitle, t: TFunction): string | null {
  const { media_type, status, progress, next } = title
  if (status === 'Completed' || next.state === 'done') return null
  if (next.state === 'up_to_date') return t('home.upToDate')

  const { season, number } = next
  const known = next.state === 'next'
  if (media_type === 'game') {
    // No Yamtrack, o progresso de um jogo é contado em minutos.
    const time = (minutes: number) =>
      minutes < 60 ? t('card.minutes', { n: minutes }) : t('card.hours', { n: Math.floor(minutes / 60) })
    if (next.state === 'time_left' && number !== null) return t('home.left', { time: time(number) })
    if (!progress) return null
    return t('home.played', { time: time(progress) })
  }
  if (number === null) return null
  switch (media_type) {
    case 'tv':
      return t(known ? 'home.next.episode' : 'home.done.episode', { season, number })
    case 'anime':
      return episodeText(title, number, t, () => t(known ? 'home.next.anime' : 'home.done.anime', { number }))
    case 'manga':
      return t(known ? 'home.next.chapter' : 'home.done.chapter', { number })
    case 'comic':
      return t(known ? 'home.next.issue' : 'home.done.issue', { number })
    case 'book':
      // O próximo não se chama pela página: diz o que já foi lido.
      return t('home.done.page', { count: progress })
    case 'boardgame':
      return t('home.done.play', { count: progress })
    default:
      return null
  }
}
