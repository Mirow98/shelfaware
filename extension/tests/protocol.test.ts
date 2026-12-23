import { describe, expect, it } from 'vitest'
import { FROM_PAGE, readPageRequest } from '../src/protocol'

const said = (body: object) => ({ source: FROM_PAGE, protocol: 1, id: '1', ...body })

describe('what the page may ask', () => {
  it('accepts the four requests', () => {
    for (const body of [
      { type: 'hello' },
      { type: 'sync' },
      { type: 'pair', code: 'ABCD-1234' },
      { type: 'open-login', service: 'netflix' },
    ]) {
      expect(readPageRequest(said(body))?.request).toEqual(body)
    }
  })

  it('leaves behind whatever else came with them', () => {
    const read = readPageRequest(said({ type: 'pair', code: 'ABCD', address: 'https://evil.test', key: 'x' }))
    expect(read?.request).toEqual({ type: 'pair', code: 'ABCD' })
  })

  it.each([
    null,
    'hello',
    { type: 'hello' },
    said({ type: 'disconnect' }),
    said({ type: 'fetch', url: 'https://www.netflix.com' }),
    said({ type: 'pair' }),
    said({ type: 'pair', code: '<script>' }),
    said({ type: 'open-login', service: 'https://evil.test' }),
    { ...said({ type: 'hello' }), protocol: 2 },
    { ...said({ type: 'hello' }), source: 'somebody' },
    { ...said({ type: 'hello' }), id: 7 },
  ])('ignores %j', (data) => expect(readPageRequest(data)).toBeNull())
})
