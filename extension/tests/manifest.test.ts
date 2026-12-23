import { describe, expect, it } from 'vitest'
import config from '../wxt.config'

describe('the manifest', () => {
  const manifest = config.manifest as { permissions: string[] }

  it('never asks to see cookies or to watch requests', () => {
    for (const name of ['cookies', 'webRequest', 'webRequestBlocking', 'history']) {
      expect(manifest.permissions).not.toContain(name)
    }
  })
})
