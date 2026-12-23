/**
 * Endereços guardados pelo Yamtrack apontam para imagens grandes (no IGDB, o
 * arquivo original). Uma estante mostra dezenas delas: pede a versão menor.
 */
export function coverSources(url: string): { src: string; srcSet?: string } {
  if (url.startsWith('https://image.tmdb.org/t/p/')) {
    return { src: url.replace(/\/t\/p\/[^/]+\//, '/t/p/w342/') }
  }
  if (url.startsWith('https://images.igdb.com/')) {
    const sized = (size: string) => url.replace(/\/t_[a-z0-9_]+\//, `/${size}/`)
    return {
      src: sized('t_cover_big'),
      srcSet: `${sized('t_cover_big')} 1x, ${sized('t_cover_big_2x')} 2x`,
    }
  }
  return { src: url }
}
