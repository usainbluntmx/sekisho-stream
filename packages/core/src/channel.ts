import { randomBytes } from 'node:crypto'
import { contract, type Keypair } from '@stellar/stellar-sdk'
import type { Chain } from './chain.ts'

type Tx<T> = Promise<contract.AssembledTransaction<T>>

/** Methods of the vendored `channel-factory` contract used here. */
type FactoryContract = {
  open(args: {
    salt: Buffer
    token: string
    from: string
    commitment_key: Buffer
    to: string
    amount: bigint
    refund_waiting_period: number
  }): Tx<string>
}

/** Methods of the vendored `channel` contract used here. */
type ChannelContract = {
  top_up(args: { amount: bigint }): Tx<null>
  settle(args: { amount: bigint; sig: Buffer }): Tx<null>
  close_start(): Tx<null>
}

function options({ network }: Chain, signer: Keypair) {
  return {
    networkPassphrase: network.passphrase,
    rpcUrl: network.rpcUrl,
    publicKey: signer.publicKey(),
    ...contract.basicNodeSigner(signer, network.passphrase),
  }
}

async function bind<T>(chain: Chain, contractId: string, signer: Keypair) {
  return (await contract.Client.from({ contractId, ...options(chain, signer) })) as contract.Client & T
}

async function send<T>(tx: contract.AssembledTransaction<T>) {
  const sent = await tx.signAndSend()
  const txHash = sent.sendTransactionResponse?.hash
  const response = sent.getTransactionResponse
  const ledger = response?.status === 'SUCCESS' ? response.ledger : undefined
  if (!txHash || ledger === undefined) throw new Error('Transaction result is missing its hash or ledger')
  return { result: sent.result, txHash, ledger }
}

export async function deployFactory(
  chain: Chain,
  admin: Keypair,
  wasm: { factory: string; channel: string },
) {
  const tx = await contract.Client.deploy(
    { admin: admin.publicKey(), wasm_hash: Buffer.from(wasm.channel, 'hex') },
    { ...options(chain, admin), wasmHash: wasm.factory, format: 'hex' },
  )
  const { result, txHash } = await send(tx)
  return { factory: result.options.contractId, txHash }
}

export type OpenChannelParams = {
  factory: string
  token: string
  funder: Keypair
  recipient: string
  /** Ed25519 key the funder signs commitments with. Keep it separate from the funder account. */
  commitmentKey: Keypair
  amount: bigint
  refundWaitingPeriod: number
  salt?: Buffer
}

/** Opens a channel through the factory. The funder deposits `amount` in the same transaction. */
export async function openChannel(chain: Chain, p: OpenChannelParams) {
  const factory = await bind<FactoryContract>(chain, p.factory, p.funder)
  const tx = await factory.open({
    salt: p.salt ?? randomBytes(32),
    token: p.token,
    from: p.funder.publicKey(),
    commitment_key: Buffer.from(p.commitmentKey.rawPublicKey()),
    to: p.recipient,
    amount: p.amount,
    refund_waiting_period: p.refundWaitingPeriod,
  })
  const { result, txHash, ledger } = await send(tx)
  return { channel: result, txHash, ledger }
}

/** Withdraws up to a signed cumulative `amount` to the recipient without closing the channel. */
export async function settle(
  chain: Chain,
  recipient: Keypair,
  channel: string,
  commitment: { amount: bigint; signature: Uint8Array },
) {
  const client = await bind<ChannelContract>(chain, channel, recipient)
  const tx = await client.settle({ amount: commitment.amount, sig: Buffer.from(commitment.signature) })
  return (await send(tx)).txHash
}

/** Starts a unilateral close by the funder. Refund becomes possible after the waiting period. */
export async function closeStart(chain: Chain, funder: Keypair, channel: string) {
  const client = await bind<ChannelContract>(chain, channel, funder)
  return (await send(await client.close_start())).txHash
}

export async function topUp(chain: Chain, funder: Keypair, channel: string, amount: bigint) {
  const client = await bind<ChannelContract>(chain, channel, funder)
  return (await send(await client.top_up({ amount }))).txHash
}
