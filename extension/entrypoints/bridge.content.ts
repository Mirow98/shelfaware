import { defineContentScript } from 'wxt/utils/define-content-script'
import { startBridge } from '../src/bridge'

export default defineContentScript({
  // Sem endereço no manifesto: é registrado ao conectar, só para a instância.
  matches: [],
  registration: 'runtime',
  main() {
    const page = window as Window & { shelfawareBridge?: boolean }
    // Registrado e injetado na mesma aba, rodaria duas vezes.
    if (page.shelfawareBridge) return
    page.shelfawareBridge = true
    void startBridge(window)
  },
})
