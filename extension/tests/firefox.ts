// O que o navegador simulado do WXT não faz: permissões, scripts, abas e ícone.
import { vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

export type Tab = { id: number; url: string; active?: boolean }

export function fakeFirefox() {
  fakeBrowser.reset()
  const granted = new Set<string>()
  const tabs: Tab[] = []
  const said: { tab: number; message: unknown }[] = []
  const calls = {
    contains: vi.fn(async ({ origins = [] }: { origins?: string[] }) => origins.every((one) => granted.has(one))),
    request: vi.fn(async ({ origins = [] }: { origins?: string[] }) => {
      for (const one of origins) granted.add(one)
      return true
    }),
    remove: vi.fn(async ({ origins = [] }: { origins?: string[] }) => {
      for (const one of origins) granted.delete(one)
      return true
    }),
    register: vi.fn(async () => undefined),
    unregister: vi.fn(async () => undefined),
    execute: vi.fn(async (): Promise<unknown[]> => []),
    badge: vi.fn(async () => undefined),
    openTab: vi.fn(async () => ({})),
    openWindow: vi.fn(async () => ({ id: 7 })),
    closeWindow: vi.fn(async () => undefined),
    query: vi.fn(async (filter: { active?: boolean } = {}) => tabs.filter((tab) => !filter.active || tab.active)),
    sendToTab: vi.fn(async (tab: number, message: unknown) => {
      said.push({ tab, message })
    }),
  }
  Object.assign(fakeBrowser.permissions, { contains: calls.contains, request: calls.request, remove: calls.remove })
  Object.assign(fakeBrowser.scripting, {
    registerContentScripts: calls.register,
    unregisterContentScripts: calls.unregister,
    executeScript: calls.execute,
  })
  Object.assign(fakeBrowser.action, { setBadgeText: calls.badge })
  Object.assign(fakeBrowser.tabs, { query: calls.query, sendMessage: calls.sendToTab, create: calls.openTab })
  Object.assign(fakeBrowser.windows, { create: calls.openWindow, remove: calls.closeWindow })
  Object.assign(fakeBrowser.runtime, {
    id: 'extension@shelfaware',
    getURL: (path: string) => `moz-extension://abc${path}`,
    getManifest: () => ({ version: '0.1.0' }),
    getPlatformInfo: async () => ({ os: 'linux' }),
  })
  Object.assign(fakeBrowser.i18n, { getUILanguage: () => 'pt-BR' })
  return { granted, tabs, said, calls, browser: fakeBrowser }
}
