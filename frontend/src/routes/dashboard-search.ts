// O período mora no endereço: voltar de uma página de título cai no mesmo lugar.

/** Um ano, ou tudo o que há na biblioteca. */
export type Period = number | 'tudo'

export type DashboardSearch = { periodo?: Period }

/** O endereço vem de fora: o que não fizer sentido é ignorado. */
export function parseDashboardSearch(raw: Record<string, unknown>): DashboardSearch {
  const { periodo } = raw
  const year = Number.isInteger(periodo) && (periodo as number) >= 1900 && (periodo as number) <= 9999
  return { periodo: periodo === 'tudo' || year ? (periodo as Period) : undefined }
}
