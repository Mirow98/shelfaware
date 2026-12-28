export const LIST_FILTERS = ['all', 'goals', 'auto', 'shared', 'closed'] as const
export type ListFilter = (typeof LIST_FILTERS)[number]

/** O filtro fica no endereço: voltar de uma lista cai no mesmo lugar. */
export function parseListsSearch(raw: Record<string, unknown>): { filtro?: ListFilter } {
  const found = LIST_FILTERS.find((one) => one === raw.filtro)
  return { filtro: found === 'all' ? undefined : found }
}
