/**
 * As datas são lidas e escritas no fuso da instância: os primeiros caracteres
 * do que o servidor manda já são a data e a hora de lá.
 */
export const dateValue = (value: string | null, time: boolean) => (value ? value.slice(0, time ? 16 : 10) : '')

export const FIELD = 'h-11 w-full min-w-0 rounded-lg bg-bg px-3 text-ink ring-1 ring-white/20 [color-scheme:dark]'
export const SAVE = 'h-11 flex-none rounded-lg bg-ink px-4 text-sm font-semibold text-sidebar aria-disabled:opacity-60'

/** Agora, como o campo de data espera. Só para mostrar: sem mexer, nada é enviado. */
export function nowValue(time: boolean) {
  const now = new Date()
  const two = (value: number) => String(value).padStart(2, '0')
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  return time ? `${day}T${two(now.getHours())}:${two(now.getMinutes())}` : day
}
