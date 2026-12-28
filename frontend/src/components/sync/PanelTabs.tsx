// As abas de um painel: importar e exportar, a conta e a lista de desejos.
import * as Tabs from '@radix-ui/react-tabs'
import type { ReactNode } from 'react'

const LIST = 'flex overflow-x-auto border-b border-board'
const TAB =
  'h-11 flex-none border-b-3 border-transparent px-3 text-sm font-semibold text-quiet data-[state=active]:border-ink data-[state=active]:text-ink'

type Props<T extends string> = {
  label: string
  tabs: readonly { id: T; label: string }[]
  value: T
  onChange: (value: T) => void
  /** O que a aba aberta mostra. */
  children: ReactNode
}

export function PanelTabs<T extends string>({ label, tabs, value, onChange, children }: Props<T>) {
  return (
    <Tabs.Root value={value} onValueChange={(next) => onChange(next as T)} className="flex flex-col gap-4">
      <Tabs.List aria-label={label} className={LIST}>
        {tabs.map((one) => (
          <Tabs.Trigger key={one.id} value={one.id} className={TAB}>
            {one.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value={value}>{children}</Tabs.Content>
    </Tabs.Root>
  )
}
