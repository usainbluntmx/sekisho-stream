import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NetworkName } from './network.ts'

export type Deployment = {
  network: NetworkName
  admin: string
  token: string
  channelWasmHash: string
  factoryWasmHash: string
  factory: string
  /** Transaction hashes, keyed by what they did. */
  txs: Record<string, string>
  /** Outcome of the latest `pnpm e2e` run on this network. */
  e2e?: {
    channel: string
    paidCalls: number
    collected: string
    txs: Record<string, string>
    rpc: Record<string, unknown>
    ranAt: string
  }
  updatedAt: string
}

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

export const deploymentPath = (network: NetworkName, root = ROOT) =>
  join(root, 'deployments', `${network}.json`)

export async function readDeployment(network: NetworkName, root = ROOT): Promise<Deployment | null> {
  try {
    return JSON.parse(await readFile(deploymentPath(network, root), 'utf8')) as Deployment
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

export async function writeDeployment(deployment: Deployment, root = ROOT): Promise<string> {
  const path = deploymentPath(deployment.network, root)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(deployment, null, 2)}\n`)
  return path
}
