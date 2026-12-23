import { browser } from 'wxt/browser'
import { defineBackground } from 'wxt/utils/define-background'
import { createBackground } from '../src/background'

const ALARM = 'sync'

export default defineBackground(() => {
  const background = createBackground()
  // A cada hora confere se já passou um dia; logo ao abrir, depois de uns minutos.
  const schedule = () => browser.alarms.create(ALARM, { delayInMinutes: 3, periodInMinutes: 60 })

  browser.runtime.onMessage.addListener((message, sender) => background.handle(message, sender))
  browser.alarms.onAlarm.addListener((alarm) => void (alarm.name === ALARM && background.tick()))
  browser.runtime.onStartup.addListener(() => void schedule())
  browser.runtime.onInstalled.addListener(() => {
    void schedule()
    void background.restore()
  })
  browser.permissions.onAdded.addListener(() => void background.finishPairing().then(background.restore))
  browser.permissions.onRemoved.addListener(() => void background.announce())
})
