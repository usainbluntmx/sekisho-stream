import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readDeployment, writeDeployment, type Deployment } from './deployment.ts'

const sample: Deployment = {
  network: 'local',
  admin: 'GADMIN',
  token: 'CTOKEN',
  channelWasmHash: 'aa',
  factoryWasmHash: 'bb',
  factory: 'CFACTORY',
  txs: { deployFactory: 'cc' },
  updatedAt: '2026-12-14T00:00:00.000Z',
}

describe('deployment files', () => {
  let root: string
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'sekisho-'))
  })
  afterEach(() => rm(root, { recursive: true, force: true }))

  it('returns null before anything is deployed', async () => {
    expect(await readDeployment('testnet', root)).toBeNull()
  })

  it('round-trips a deployment', async () => {
    const path = await writeDeployment(sample, root)
    expect(path).toBe(join(root, 'deployments', 'local.json'))
    expect(await readDeployment('local', root)).toEqual(sample)
  })
})
