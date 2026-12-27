/**
 * Endereços guardados pelo Yamtrack apontam para imagens grandes (no IGDB, o
 * arquivo original). Uma estante mostra dezenas delas: pede a versão menor.
 */
export function coverSources(url: string, large = false): { src: string; srcSet?: string } {
  if (url.startsWith('https://image.tmdb.org/t/p/')) {
    return { src: url.replace(/\/t\/p\/[^/]+\//, large ? '/t/p/w780/' : '/t/p/w342/') }
  }
  if (url.startsWith('https://images.igdb.com/')) {
    const sized = (size: string) => url.replace(/\/t_[a-z0-9_]+\//, `/${size}/`)
    if (large) return { src: sized('t_cover_big_2x') }
    return {
      src: sized('t_cover_big'),
      srcSet: `${sized('t_cover_big')} 1x, ${sized('t_cover_big_2x')} 2x`,
    }
  }
  if (url.startsWith('https://coverartarchive.org/') && url.endsWith('/front-500')) {
    const sized = (size: number) => url.replace(/front-500$/, `front-${size}`)
    if (large) return { src: sized(500) }
    return { src: sized(250), srcSet: `${sized(250)} 1x, ${sized(500)} 2x` }
  }
  return { src: url }
}
