// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Status } from '../src/background'
import { startPopup } from '../src/popup'
import { fakeFirefox } from './firefox'

const PAGE = readFileSync(resolve('entrypoints/popup/index.html'), 'utf8')
const settle = () => new Promise((done) => setTimeout(done, 20))
const idle: Status = {
  connected: false,
  address: '',
  waiting: false,
  permitted: false,
  running: false,
  problem: null,
  version: '0.1.0',
  services: [],
}

describe('the window of the icon', () => {
  let firefox: ReturnType<typeof fakeFirefox>
  let status: Status
  let popup: ReturnType<typeof startPopup>
  const order: string[] = []
  const send = vi.fn()

  beforeEach(() => {
    firefox = fakeFirefox()
    status = idle
    order.length = 0
    send.mockReset().mockImplementation(async (message: { request: { type: string } }) => {
      order.push(message.request.type)
      return status
    })
    Object.assign(firefox.browser.runtime, { sendMessage: send })
    firefox.calls.request.mockImplementation(async () => {
      order.push('permission')
      return true
    })
    document.documentElement.innerHTML = PAGE.replace(/<script[^>]*><\/script>/, '')
  })
  afterEach(() => popup.stop())

  const open = async () => {
    popup = startPopup(document)
    await popup.ready
  }
  const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T
  const type = (id: string, value: string) => {
    $(id).value = value
    $(id).dispatchEvent(new Event('input'))
  }
  const submit = () => $('submit').click()

  it('fills the address and the code from the open Shelfaware', async () => {
    firefox.tabs.push({ id: 3, url: 'http://127.0.0.1:8100/app/sincronizacao', active: true })
    firefox.calls.execute.mockResolvedValue([
      { result: { url: 'http://127.0.0.1:8100/app/sincronizacao', code: 'ABCD-1234' } },
    ])

    await open()

    expect($('address').value).toBe('http://127.0.0.1:8100')
    expect($('code').value).toBe('ABCD-1234')
  })

  it('asks Firefox for the permission in the click itself, then hands over the code', async () => {
    await open()
    type('address', 'http://127.0.0.1:8100')
    type('code', 'ABCD')
    order.length = 0

    submit()

    expect(order).toEqual(['permission', 'pair'])
    expect(firefox.calls.request).toHaveBeenCalledWith({ origins: ['http://127.0.0.1/*'] })
    expect(send).toHaveBeenCalledWith({
      from: 'popup',
      request: { type: 'pair', address: 'http://127.0.0.1:8100', code: 'ABCD' },
    })
  })

  it('cancels when the permission is denied', async () => {
    await open()
    firefox.calls.request.mockResolvedValue(false)
    type('address', 'https://example.org')
    type('code', 'ABCD')

    submit()
    await settle()

    expect(order.at(-1)).toBe('cancel-pair')
  })

  it('warns about http away from this computer and waits for the confirmation', async () => {
    await open()
    type('address', 'http://192.168.0.10:8100')
    type('code', 'ABCD')

    submit()

    expect($('unprotected').hidden).toBe(false)
    expect(firefox.calls.request).not.toHaveBeenCalled()

    $('accept').checked = true
    submit()

    expect(firefox.calls.request).toHaveBeenCalledWith({ origins: ['http://192.168.0.10/*'] })
  })

  it('shows the state, the last sync and the buttons once connected', async () => {
    status = {
      ...idle,
      connected: true,
      permitted: true,
      address: 'https://example.org',
      services: [{ id: 'trial', name: 'Teste', state: 'ok', lastSyncAt: null }],
    }

    await open()

    expect($('connect').hidden).toBe(true)
    expect($('connected').hidden).toBe(false)
    expect($('where').textContent).toBe('https://example.org')
    expect($('services').textContent).toContain('ainda não sincronizado')
    $('sync').click()
    $('open').click()
    expect(order).toContain('sync')
    expect(firefox.calls.openTab).toHaveBeenCalledWith({ url: 'https://example.org/app/sincronizacao' })
  })

  it('disconnects only on the second click', async () => {
    status = { ...idle, connected: true, permitted: true, address: 'https://example.org' }
    await open()

    $('disconnect').click()

    expect(order).not.toContain('disconnect')
    expect($('disconnect').textContent).toBe('Desconectar mesmo?')

    $('disconnect').click()

    expect(order).toContain('disconnect')
  })
})
