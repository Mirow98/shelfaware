import type { ReactNode } from 'react'
import { Board } from './Card'

/** Ocupa o lugar de um card enquanto os dados não chegam, no mesmo tamanho. */
export function CardPlaceholder() {
  return (
    <div className="min-w-0 animate-pulse" aria-hidden="true">
      <div className="px-[9px]">
        <div className="aspect-2/3 w-full rounded-t bg-panel" />
      </div>
      <Board />
      <div className="px-[9px] pt-2.5">
        <div className="flex h-5 items-center">
          <div className="h-3 w-4/5 rounded bg-panel" />
        </div>
        <div className="mt-[3px] flex h-[18px] items-center">
          <div className="h-2.5 w-1/2 rounded bg-panel" />
        </div>
      </div>
    </div>
  )
}

/** Aviso no lugar de um conteúdo: vazio ou erro, sempre com o que fazer. */
export function Notice({ role, message, children }: { role?: 'alert'; message: string; children?: ReactNode }) {
  return (
    <div role={role} className="flex flex-col items-center gap-3 rounded-lg bg-panel px-6 py-10 text-center">
      <p className="text-soft">{message}</p>
      {children}
    </div>
  )
}
