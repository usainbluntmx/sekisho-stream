import { NETWORK_PASSPHRASE, SOROBAN_RPC_URLS, STELLAR_TESTNET, type NetworkId } from '@stellar/mpp'

export type NetworkName = 'testnet' | 'local'

export type Network = {
  name: NetworkName
  /**
   * MPP network id. The local network runs with the testnet passphrase, so it
   * shares this id and commitments are built exactly as they are on testnet.
   */
  id: NetworkId
  passphrase: string
  rpcUrl: string
  friendbotUrl: string
}

/** TLS front of `localnet/compose.yml`: the MPP SDK only accepts https RPC URLs. */
const LOCAL_ORIGIN = 'https://localhost:8443'

const DEFAULTS: Record<NetworkName, { rpcUrl: string; friendbotUrl: string }> = {
  testnet: {
    rpcUrl: SOROBAN_RPC_URLS[STELLAR_TESTNET],
    friendbotUrl: 'https://friendbot.stellar.org',
  },
  local: {
    rpcUrl: `${LOCAL_ORIGIN}/rpc`,
    friendbotUrl: `${LOCAL_ORIGIN}/friendbot`,
  },
}

/**
 * Resolves the target network from the environment.
 *
 * - `STELLAR_NETWORK`: `testnet` (default) or `local`
 * - `STELLAR_RPC_URL`, `STELLAR_FRIENDBOT_URL`: optional overrides
 */
export function resolveNetwork(env: NodeJS.ProcessEnv = process.env): Network {
  const name = env.STELLAR_NETWORK ?? 'testnet'
  if (name !== 'testnet' && name !== 'local') {
    throw new Error(`Unsupported STELLAR_NETWORK "${name}". Use "testnet" or "local".`)
  }
  const defaults = DEFAULTS[name]
  return {
    name,
    id: STELLAR_TESTNET,
    passphrase: NETWORK_PASSPHRASE[STELLAR_TESTNET],
    rpcUrl: env.STELLAR_RPC_URL ?? defaults.rpcUrl,
    friendbotUrl: env.STELLAR_FRIENDBOT_URL ?? defaults.friendbotUrl,
  }
}
