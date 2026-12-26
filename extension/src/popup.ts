// A janela do ícone: conectar, ver o estado e pedir uma sincronização.
import { browser } from 'wxt/browser'
import { isProtected, originPattern, readAddress } from './address'
import type { PopupRequest, PopupService, Status } from './background'
import { texts } from './texts'

/** O que se lê da aba aberta, só quando ela é o Shelfaware (roda dentro dela). */
function readTab() {
  if (!document.querySelector('meta[name="application-name"][content="Shelfaware"]')) return null
  return { url: location.href, code: document.querySelector('[data-shelfaware-code]')?.textContent?.trim() ?? '' }
}

const ask = (request: PopupRequest) =>
  browser.runtime.sendMessage({ from: 'popup', request }) as Promise<Status>

export function startPopup(page: Document) {
  const language = browser.i18n.getUILanguage()
  const t = texts(language)
  const $ = <T extends HTMLElement>(id: string) => page.getElementById(id) as T
  const address = $<HTMLInputElement>('address')
  const code = $<HTMLInputElement>('code')
  const accept = $<HTMLInputElement>('accept')
  let last: Status | undefined
  // Um aviso do próprio formulário, que não vem do segundo plano.
  let formProblem = ''
  let leaving = false
  // De qual serviço o texto das condições está aberto.
  let asking = ''
  let drawn = ''

  page.documentElement.lang = language
  for (const element of page.querySelectorAll<HTMLElement>('[data-t]')) {
    element.textContent = t[element.dataset.t as 'connect']
  }

  const day = (value: string) =>
    new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))

  function show(status: Status) {
    last = status
    const waiting = !status.connected && status.waiting
    $('connect').hidden = status.connected || waiting
    $('waiting').hidden = !waiting
    $('connected').hidden = !status.connected

    const problem = formProblem || (status.problem && !waiting ? t.problem[status.problem] : '')
    $('problem').textContent = problem
    $('problem').hidden = !problem

    $('waiting-for').textContent = t.waiting.replace('{address}', status.address)
    $('where').textContent = status.address
    $('no-permission').hidden = status.permitted
    $('sync').hidden = !status.services.some((one) => one.on)
    $<HTMLButtonElement>('sync').disabled = status.running || !status.permitted
    $('sync').textContent = status.running ? t.syncing : t.sync
    $('disconnect').textContent = leaving ? t.reallyDisconnect : t.disconnect
    $('reading').hidden = status.read === null
    $('read').textContent = t.read.replace('{count}', String(status.read ?? 0))

    // A janela se atualiza a cada segundo: só redesenha o que mudou, para não
    // trocar um botão debaixo do clique.
    const next = JSON.stringify([status.services, status.address, asking])
    if (next === drawn) return
    drawn = next
    $('services').replaceChildren(...status.services.map((one) => service(one, status.address)))
  }

  function service(one: PopupService, where: string) {
    const item = page.createElement('li')
    const fill = (text: string) =>
      text
        .replaceAll('{name}', one.name)
        .replace('{address}', where)
        .replace('{profile}', one.found ?? one.profile ?? '')
    const say = (text: string) => {
      const line = page.createElement('span')
      line.textContent = fill(text)
      item.append(line)
    }
    const button = (name: string, text: string, click: () => void, primary = false) => {
      const made = page.createElement('button')
      made.type = 'button'
      made.dataset.act = name
      made.textContent = fill(text)
      if (primary) made.className = 'primary'
      made.addEventListener('click', click)
      item.append(made)
    }
    const send = (type: 'confirm' | 'turn-off' | 'login') => () => void act({ type, service: one.id })
    // O Firefox só aceita pedir permissão no próprio clique.
    const enable = () => {
      const allowed = browser.permissions.request({ origins: [one.origin] })
      asking = ''
      void act({ type: 'enable', service: one.id })
      void allowed.then((yes) => (yes ? undefined : act({ type: 'turn-off', service: one.id })))
    }
    const redraw = (value: string) => () => {
      asking = value
      if (last) show(last)
    }

    if (one.on) {
      item.append(one.name)
      const own = one.state === 'changed' ? t.own[one.id]?.changed : undefined
      const state = one.state === 'ok' && !one.lastSyncAt ? t.never : (own ?? t.state[one.state])
      const when = one.lastSyncAt ? t.last.replace('{date}', day(one.lastSyncAt)) : ''
      say([state, when].filter(Boolean).join(' · '))
      say(one.state === 'other_profile' ? t.switchTo : t.profile)
      if (one.state === 'needs_login') {
        say(t.containers)
        button('login', t.enter, send('login'), true)
      }
      button('turn-off', t.turnOff, send('turn-off'))
    } else if (one.found) {
      say(t.isProfile)
      say(t.otherProfileHint)
      button('confirm', t.yes, send('confirm'), true)
      button('turn-off', t.no, send('turn-off'))
    } else if (one.turning) {
      item.append(one.name)
      say(one.checking ? t.checking : ((one.state === 'changed' && t.own[one.id]?.changed) || t.state[one.state]))
      if (!one.checking) {
        if (one.state === 'needs_login') {
          say(t.containers)
          button('login', t.enter, send('login'), true)
        }
        button('retry', t.retry, enable)
      }
      button('turn-off', t.cancel, send('turn-off'))
    } else if (asking === one.id) {
      say(t.own[one.id]?.conditions ?? t.conditions)
      button('agree', t.agree, enable, true)
      button('back', t.cancel, redraw(''))
    } else {
      button('turn-on', t.turnOn, redraw(one.id), true)
    }
    return item
  }

  const act = (request: PopupRequest) => ask(request).then(show)
  const warn = () => {
    const where = readAddress(address.value)
    $('unprotected').hidden = !where || isProtected(where)
  }

  // O Firefox só aceita pedir permissão no próprio clique: nada de `await` antes.
  function request(where: string) {
    return browser.permissions.request({ origins: [originPattern(where)] })
  }

  $('connect').addEventListener('submit', (event) => {
    event.preventDefault()
    const where = readAddress(address.value)
    warn()
    formProblem = !where ? t.badAddress : !code.value.trim() ? t.noCode : ''
    if (formProblem || !where || (!isProtected(where) && !accept.checked)) {
      if (last) show(last)
      return
    }
    const allowed = request(where)
    // Vai já: a janela pode fechar enquanto o Firefox pergunta.
    void act({ type: 'pair', address: where, code: code.value.trim() })
    void allowed.then((yes) => (yes ? undefined : act({ type: 'cancel-pair' })))
  })
  address.addEventListener('input', () => {
    formProblem = ''
    accept.checked = false
    warn()
  })
  code.addEventListener('input', () => {
    formProblem = ''
  })
  for (const id of ['allow', 'allow-pending']) {
    $(id).addEventListener('click', () => {
      if (!last?.address) return
      void request(last.address).then((yes) => (yes ? act({ type: 'restore' }) : undefined))
    })
  }
  $('cancel').addEventListener('click', () => void act({ type: 'cancel-pair' }))
  $('stop').addEventListener('click', () => void act({ type: 'cancel' }))
  $('sync').addEventListener('click', () => void act({ type: 'sync' }))
  $('open').addEventListener('click', () => {
    if (last) void browser.tabs.create({ url: `${last.address}/app/sincronizacao` }).then(() => window.close())
  })
  $('disconnect').addEventListener('click', () => {
    // Dois cliques: conectar de novo pede um código novo.
    if (!leaving) {
      leaving = true
      if (last) show(last)
      return
    }
    leaving = false
    void act({ type: 'disconnect' })
  })

  /** Com o Shelfaware na aba aberta, o formulário já vem preenchido. */
  async function prefill() {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
    if (tab?.id === undefined) return
    const [found] = await browser.scripting.executeScript({ target: { tabId: tab.id }, func: readTab })
    const read = found?.result as ReturnType<typeof readTab>
    const where = read && readAddress(read.url)
    if (!where || address.value || code.value) return
    address.value = where
    code.value = read.code
    warn()
    if (read.code) $('submit').focus()
  }

  async function start() {
    const status = await ask({ type: 'status' })
    show(status)
    if (status.connected) return
    // Páginas do próprio Firefox não deixam ler: fica o formulário vazio.
    await prefill().catch(() => undefined)
    if (!address.value && status.address) {
      address.value = status.address
      warn()
    }
  }

  const timer = setInterval(() => void ask({ type: 'status' }).then(show), 1_000)
  return { ready: start(), stop: () => clearInterval(timer) }
}
