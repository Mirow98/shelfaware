import { describe, expect, it } from 'vitest'
import { isAt, isProtected, originPattern, readAddress } from '../src/address'

describe('address', () => {
  it.each([
    ['prateleira.example.org', 'https://prateleira.example.org'],
    [' https://prateleira.example.org/app/sincronizacao?batch=3 ', 'https://prateleira.example.org'],
    ['http://192.168.0.10:8100/', 'http://192.168.0.10:8100'],
    ['127.0.0.1:5173', 'http://127.0.0.1:5173'],
    ['localhost:8100/app/', 'http://localhost:8100'],
    ['https://example.org/estante/app', 'https://example.org/estante'],
  ])('reads %s', (typed, address) => expect(readAddress(typed)).toBe(address))

  it.each(['', '   ', 'ftp://example.org', 'https://eu:segredo@example.org', 'http://', 'not a host'])(
    'refuses %j',
    (typed) => expect(readAddress(typed)).toBeNull(),
  )

  it('knows when the history would travel unprotected', () => {
    expect(isProtected('https://example.org')).toBe(true)
    expect(isProtected('http://127.0.0.1:8100')).toBe(true)
    expect(isProtected('http://localhost:8100')).toBe(true)
    expect(isProtected('http://192.168.0.10:8100')).toBe(false)
    expect(isProtected('http://127.0.0.1.example.org')).toBe(false)
  })

  it('asks for a permission without the port, as Firefox has it', () => {
    expect(originPattern('http://127.0.0.1:8100')).toBe('http://127.0.0.1/*')
    expect(originPattern('https://example.org/estante')).toBe('https://example.org/*')
  })

  it('compares the whole address, port and path included', () => {
    expect(isAt('http://127.0.0.1:8100/app/sincronizacao', 'http://127.0.0.1:8100')).toBe(true)
    expect(isAt('http://127.0.0.1:5173/app/', 'http://127.0.0.1:8100')).toBe(false)
    expect(isAt('https://127.0.0.1:8100/app/', 'http://127.0.0.1:8100')).toBe(false)
    expect(isAt('https://example.org/estante/app/', 'https://example.org/estante')).toBe(true)
    expect(isAt('https://example.org/estante-falsa/app/', 'https://example.org/estante')).toBe(false)
    expect(isAt('https://example.org.evil.test/app/', 'https://example.org')).toBe(false)
  })
})
