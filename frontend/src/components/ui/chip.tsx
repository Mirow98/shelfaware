import type { ButtonHTMLAttributes } from 'react'

/** Opção que liga e desliga. */
export function Chip({ on, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`flex h-11 flex-none items-center gap-2 rounded-full bg-control px-4 text-sm font-semibold hover:bg-selected aria-pressed:bg-ink aria-pressed:text-sidebar md:h-9 ${className}`}
      {...props}
    />
  )
}
