import { useState } from 'react'
import { useMedia } from '../../app/media'
import type { Menu } from '../shelf/MediaMenu'

/**
 * A mídia de uma seção. A do topo manda; o menu da própria seção só vale quando
 * o topo está em "Todas", e muda só ela.
 */
export function useSectionMedia(types: string[]): { media: string; menu: Menu | undefined; menuColumn: boolean } {
  const { media: chosen } = useMedia()
  const [own, setOwn] = useState('all')
  const picked = types.includes(own) ? own : 'all'
  const several = types.length > 1
  return {
    media: chosen === 'all' ? picked : chosen,
    menu: chosen === 'all' && several ? { options: ['all', ...types], value: picked, onChange: setOwn } : undefined,
    menuColumn: several,
  }
}
