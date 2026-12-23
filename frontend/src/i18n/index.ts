import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { readStored, writeStored } from '../app/storage'
import en from './en'
import ptBR from './pt-BR'

export const LANGUAGES = [
  { code: 'pt-BR', name: 'Português' },
  { code: 'en', name: 'English' },
] as const

export function initialLanguage(saved: string | null, browser: string): string {
  if (saved && LANGUAGES.some((l) => l.code === saved)) return saved
  return browser.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en'
}

i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: initialLanguage(readStored('language'), navigator.language),
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // o React já escapa
  initAsync: false,
})

document.documentElement.lang = i18n.language

export function changeLanguage(code: string): void {
  writeStored('language', code)
  document.documentElement.lang = code
  void i18n.changeLanguage(code)
}

export default i18n
