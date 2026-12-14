import { createHash } from 'node:crypto'
import {
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
  xdr,
} from '@stellar/stellar-sdk'
import type { Network } from './network.ts'

export type Chain = {
  network: Network
  server: rpc.Server
}

export function connect(network: Network): Chain {
  return { network, server: new rpc.Server(network.rpcUrl) }
}

export type Submitted = {
  hash: string
  ledger: number
  returnValue: xdr.ScVal | undefined
}

/** Builds, simulates, signs and submits a single-operation transaction, then waits for it. */
export async function submit(
  { network, server }: Chain,
  signer: Keypair,
  operation: xdr.Operation,
): Promise<Submitted> {
  const source = await server.getAccount(signer.publicKey())
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: network.passphrase })
    .addOperation(operation)
    .setTimeout(60)
    .build()

  const prepared = await server.prepareTransaction(tx)
  prepared.sign(signer)

  const sent = await server.sendTransaction(prepared)
  if (sent.status !== 'PENDING') {
    throw new Error(`Transaction ${sent.hash} was not accepted: ${sent.status}`)
  }

  const result = await server.pollTransaction(sent.hash, { attempts: 30 })
  if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Transaction ${sent.hash} ended with status ${result.status}`)
  }
  return { hash: sent.hash, ledger: result.ledger, returnValue: result.returnValue }
}

/** Funds an account with friendbot. An account that already exists is left as is. */
export async function fund({ network, server }: Chain, address: string): Promise<void> {
  const exists = await server.getAccount(address).then(
    () => true,
    () => false,
  )
  if (exists) return

  const res = await fetch(`${network.friendbotUrl}?addr=${encodeURIComponent(address)}`)
  if (!res.ok) {
    throw new Error(`Friendbot could not fund ${address}: HTTP ${res.status} ${await res.text()}`)
  }
}

export function wasmHash(wasm: Uint8Array): string {
  return createHash('sha256').update(wasm).digest('hex')
}

/** Uploads contract code and returns its hash. Uploading code that is already on chain is a no-op. */
export async function uploadWasm(chain: Chain, signer: Keypair, wasm: Uint8Array) {
  const hash = wasmHash(wasm)
  const { hash: txHash } = await submit(chain, signer, Operation.uploadContractWasm({ wasm }))
  return { wasmHash: hash, txHash }
}

/** Returns the native XLM asset contract, deploying it first on a fresh network. */
export async function ensureNativeSac(chain: Chain, signer: Keypair): Promise<string> {
  const id = Asset.native().contractId(chain.network.passphrase)
  const deployed = await chain.server
    .getContractData(id, xdr.ScVal.scvLedgerKeyContractInstance())
    .then(
      () => true,
      () => false,
    )
  if (!deployed) {
    await submit(chain, signer, Operation.createStellarAssetContract({ asset: Asset.native() }))
  }
  return id
}
