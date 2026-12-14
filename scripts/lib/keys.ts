import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Keypair } from '@stellar/stellar-sdk'
import type { NetworkName } from '@sekisho/core'

const KEYS_DIR = new URL('../../.keys/', import.meta.url).pathname

/**
 * Loads a named test key, creating it on first use. Keys live in `.keys/<network>/`
 * (git-ignored, mode 600). Never point this at an account that holds real funds.
 */
export async function loadKey(network: NetworkName, name: string): Promise<Keypair> {
  const dir = join(KEYS_DIR, network)
  const path = join(dir, name)
  try {
    return Keypair.fromSecret((await readFile(path, 'utf8')).trim())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
  const key = Keypair.random()
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await writeFile(path, `${key.secret()}\n`, { mode: 0o600 })
  return key
}
