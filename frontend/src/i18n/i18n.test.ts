import { describe, expect, it } from 'vitest'
import en from './en'
import { initialLanguage } from '.'
import ptBR from './pt-BR'

const keys = (node: object, prefix = ''): string[] =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string' ? [prefix + key] : keys(value as object, `${prefix}${key}.`),
  )

describe('translations', () => {
  it('has the same keys in both languages', () => {
    expect(keys(en).sort()).toEqual(keys(ptBR).sort())
  })

  it('follows the saved choice, else the browser', () => {
    expect(initialLanguage(null, 'pt-PT')).toBe('pt-BR')
    expect(initialLanguage(null, 'de-DE')).toBe('en')
    expect(initialLanguage('en', 'pt-BR')).toBe('en')
    expect(initialLanguage('xx', 'en-US')).toBe('en')
  })
})
