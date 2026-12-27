import type { TFunction } from 'i18next'
import { formatDay } from '../../app/format'
import type { Song } from '../../app/music'

export type Said = { status: Song['status'] | null; times: number; heard_at: string | null }

/** "3×, 2 de nov." — o que se sabe de quando a música foi ouvida; vazio fora da biblioteca. */
export function heardText({ status, times, heard_at }: Said, t: TFunction, language: string): string {
  if (!status) return ''
  if (status === 'Planning') return t('status.Planning', { context: 'music' })
  const known = [times > 1 && `${times}×`, heard_at && formatDay(heard_at, language)].filter(Boolean)
  return known.join(', ') || t('status.Completed', { context: 'music' })
}
