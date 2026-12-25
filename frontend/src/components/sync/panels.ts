/** Os painéis da grade; qual está aberto fica no endereço (`?service=`). */
export const PANELS = ['netflix', 'steam'] as const
export type Panel = (typeof PANELS)[number]
