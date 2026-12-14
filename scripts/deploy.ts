import { connect, resolveNetwork, writeDeployment } from '@sekisho/core'
import { deploy } from './lib/deploy.ts'
import { loadKey } from './lib/keys.ts'

const network = resolveNetwork()
const admin = await loadKey(network.name, 'admin')
const deployment = await deploy(connect(network), admin)
const path = await writeDeployment(deployment)

console.log(`Factory ${deployment.factory} deployed on ${network.name}`)
console.log(`Wrote ${path}`)
