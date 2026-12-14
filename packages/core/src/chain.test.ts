import { describe, expect, it } from 'vitest'
import { wasmHash } from './chain.ts'

describe('wasmHash', () => {
  it('is the hex sha256 the network uses as the code hash', () => {
    const emptyModule = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])
    expect(wasmHash(emptyModule)).toBe('93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476')
  })
})
