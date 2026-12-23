// O que o endereço do Descobrir diz: a base das estantes. Sem ela, "Misturado".
export const BASES = ['mixed', 'recent', 'favorite', 'variety', 'queue'] as const
export type Base = (typeof BASES)[number]

export function parseDiscoverSearch(raw: Record<string, unknown>): { base?: Exclude<Base, 'mixed'> } {
  const base = BASES.find((one) => one === raw.base)
  return { base: base === 'mixed' ? undefined : base }
}
