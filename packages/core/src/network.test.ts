import { NETWORK_PASSPHRASE, STELLAR_TESTNET } from '@stellar/mpp'
import { describe, expect, it } from 'vitest'
import { resolveNetwork } from './network.ts'

describe('resolveNetwork', () => {
  it('defaults to testnet', () => {
    expect(resolveNetwork({})).toEqual({
      name: 'testnet',
      id: STELLAR_TESTNET,
      passphrase: NETWORK_PASSPHRASE[STELLAR_TESTNET],
      rpcUrl: 'https://soroban-testnet.stellar.org',
      friendbotUrl: 'https://friendbot.stellar.org',
    })
  })

  it('runs the local network under the testnet passphrase', () => {
    const local = resolveNetwork({ STELLAR_NETWORK: 'local' })
    expect(local.id).toBe(STELLAR_TESTNET)
    expect(local.passphrase).toBe('Test SDF Network ; September 2015')
    expect(local.rpcUrl).toBe('https://localhost:8443/rpc')
  })

  it('applies url overrides', () => {
    const net = resolveNetwork({ STELLAR_RPC_URL: 'https://rpc.example', STELLAR_FRIENDBOT_URL: 'https://fb.example' })
    expect(net.rpcUrl).toBe('https://rpc.example')
    expect(net.friendbotUrl).toBe('https://fb.example')
  })

  it('rejects unknown networks', () => {
    expect(() => resolveNetwork({ STELLAR_NETWORK: 'mainnet' })).toThrow(/Unsupported STELLAR_NETWORK/)
  })
})
