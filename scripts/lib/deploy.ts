import { readFile } from 'node:fs/promises'
import type { Keypair } from '@stellar/stellar-sdk'
import {
  deployFactory,
  ensureNativeSac,
  fund,
  uploadWasm,
  type Chain,
  type Deployment,
} from '@sekisho/core'

const WASM_DIR = new URL('../../target/wasm32v1-none/release/', import.meta.url)

async function readWasm(name: string): Promise<Buffer> {
  try {
    return await readFile(new URL(`${name}.wasm`, WASM_DIR))
  } catch {
    throw new Error(`Missing ${name}.wasm. Run \`pnpm contracts:build\` first.`)
  }
}

/** Uploads both contracts, deploys the channel factory and resolves the payment token (native XLM). */
export async function deploy(chain: Chain, admin: Keypair): Promise<Deployment> {
  await fund(chain, admin.publicKey())

  const channel = await uploadWasm(chain, admin, await readWasm('channel'))
  const factoryCode = await uploadWasm(chain, admin, await readWasm('channel_factory'))
  const token = await ensureNativeSac(chain, admin)
  const { factory, txHash } = await deployFactory(chain, admin, {
    channel: channel.wasmHash,
    factory: factoryCode.wasmHash,
  })

  return {
    network: chain.network.name,
    admin: admin.publicKey(),
    token,
    channelWasmHash: channel.wasmHash,
    factoryWasmHash: factoryCode.wasmHash,
    factory,
    txs: {
      uploadChannelWasm: channel.txHash,
      uploadFactoryWasm: factoryCode.txHash,
      deployFactory: txHash,
    },
    updatedAt: new Date().toISOString(),
  }
}
