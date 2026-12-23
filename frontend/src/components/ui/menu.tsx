// Menu suspenso: o Radix cuida de teclado, foco e leitores de tela.
import * as Menu from '@radix-ui/react-dropdown-menu'
import { Check } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

const ITEM =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-[15px] outline-none data-highlighted:bg-selected md:min-h-10'

export const MenuRoot = Menu.Root
export const MenuTrigger = Menu.Trigger
export const MenuRadioGroup = Menu.RadioGroup

export function MenuContent({ children, ...props }: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto rounded-xl bg-control p-2 text-ink shadow-2xl"
        {...props}
      >
        {children}
      </Menu.Content>
    </Menu.Portal>
  )
}

export function MenuItem({ children, ...props }: ComponentProps<typeof Menu.Item>) {
  return (
    <Menu.Item className={ITEM} {...props}>
      {children}
    </Menu.Item>
  )
}

export function MenuRadioItem({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Menu.RadioItem value={value} className={ITEM}>
      {children}
      <Menu.ItemIndicator className="ml-auto">
        <Check size={16} aria-hidden="true" />
      </Menu.ItemIndicator>
    </Menu.RadioItem>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <Menu.Label className="px-3 pt-2 pb-1 text-[13px] text-quiet">{children}</Menu.Label>
}

export function MenuSeparator() {
  return <Menu.Separator className="mx-2 my-2 h-px bg-selected" />
}
