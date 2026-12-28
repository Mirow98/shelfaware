// O selo que diz como está um serviço ou uma importação: ícone, cor e palavra.
import type { ReactNode } from 'react'
import { CheckCircle2, Circle, CircleAlert, CircleX, Clock, LoaderCircle, Sparkles, type LucideIcon } from 'lucide-react'

export type Tone = 'ok' | 'warn' | 'bad' | 'run' | 'off' | 'clock' | 'hint'

const TONES: Record<Tone, [string, LucideIcon]> = {
  ok: ['bg-ok-bg text-ok', CheckCircle2],
  warn: ['bg-warn-bg text-warn', CircleAlert],
  bad: ['bg-bad-bg text-bad', CircleX],
  run: ['bg-run-bg text-run', LoaderCircle],
  off: ['bg-board text-soft', Circle],
  clock: ['bg-run-bg text-run', Clock],
  // O porquê de uma sugestão: não há nada em andamento.
  hint: ['bg-run-bg text-run', Sparkles],
}

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const [colors, Icon] = TONES[tone]
  return (
    <span className={`inline-flex min-h-7 items-center gap-1.5 w-fit rounded-full px-2.5 py-0.5 text-sm font-semibold ${colors}`}>
      <Icon size={15} aria-hidden="true" className={`flex-none ${tone === 'run' ? 'motion-safe:animate-spin' : ''}`} />
      {children}
    </span>
  )
}
