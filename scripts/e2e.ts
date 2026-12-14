/**
 * End-to-end check against a live network (local or testnet):
 *
 *   factory → open channel → paid MCP tool calls (off-chain vouchers) → settle
 *   → funder starts a unilateral close → gateway detects it and closes with
 *   the latest voucher before the refund window opens.
 *
 * Usage: STELLAR_NETWORK=local|testnet pnpm e2e
 */
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Keypair, StrKey, xdr } from '@stellar/stellar-sdk'
import { toBaseUnits } from '@stellar/mpp'
import { stellar as payer } from '@stellar/mpp/channel/client'
import {
  closeWithLatestCommitment,
  getChannelState,
  getLatestCommitment,
  stellar,
} from '@stellar/mpp/channel/server'
import { McpClient } from 'mppx/mcp/client'
import { Mppx, Store, Transport } from 'mppx/server'
import { z } from 'zod'
import {
  closeStart,
  connect,
  fund,
  openChannel,
  readDeployment,
  resolveNetwork,
  settle,
  writeDeployment,
  type Chain,
} from '@sekisho/core'
import { deploy } from './lib/deploy.ts'
import { loadKey } from './lib/keys.ts'

const PRICE = '0.01'
const DEPOSIT = BigInt(toBaseUnits('10', 7))
const REFUND_WAITING_PERIOD = 120

const network = resolveNetwork()
const chain = connect(network)
const log = (msg: string) => console.log(`[e2e:${network.name}] ${msg}`)

const deployment =
  (await readDeployment(network.name)) ?? (await deploy(chain, await loadKey(network.name, 'admin')))

const gateway = await loadKey(network.name, 'gateway')
const agent = Keypair.random()
const commitmentKey = Keypair.random()
await Promise.all([fund(chain, gateway.publicKey()), fund(chain, agent.publicKey())])

// 1. Agent opens a channel to the gateway through the factory.
const opened = await openChannel(chain, {
  factory: deployment.factory,
  token: deployment.token,
  funder: agent,
  recipient: gateway.publicKey(),
  commitmentKey,
  amount: DEPOSIT,
  refundWaitingPeriod: REFUND_WAITING_PERIOD,
})
const channel = opened.channel
log(`channel ${channel} opened (${opened.txHash})`)

// 2. Gateway side: an MCP server whose tool is paid through the channel.
const store = Store.memory()
const feePayer = { envelopeSigner: gateway }
let disputeClose: Promise<string | null> | undefined

const payment = Mppx.create({
  realm: 'sekisho-stream-e2e',
  secretKey: Buffer.from(Keypair.random().rawSecretKey()).toString('hex'),
  transport: Transport.mcpSdk(),
  methods: [
    stellar.channel({
      channel,
      commitmentKey: StrKey.encodeEd25519PublicKey(commitmentKey.rawPublicKey()),
      recipient: gateway.publicKey(),
      currency: deployment.token,
      network: network.id,
      rpcUrl: network.rpcUrl,
      store,
      feePayer,
      onDisputeDetected: () => {
        disputeClose ??= closeWithLatestCommitment({
          store,
          channel,
          feePayer,
          network: network.id,
          rpcUrl: network.rpcUrl,
        })
      },
    }),
  ],
})

const server = new McpServer({ name: 'e2e-gateway', version: '0.1.0' })
server.registerTool(
  'fx_quote',
  { description: `Spot FX quote. ${PRICE} XLM per call.`, inputSchema: { pair: z.string() } },
  async ({ pair }, extra) => {
    const result = await payment.channel({ amount: PRICE, channel, description: 'fx_quote' })(extra)
    if (result.status === 402) throw result.challenge
    return result.withReceipt({ content: [{ type: 'text', text: `${pair} 0.1234` }] })
  },
)

// 3. Agent side: an MCP client that pays challenges with channel vouchers.
const client = new Client({ name: 'e2e-agent', version: '0.1.0' })
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
const agentClient = McpClient.wrap(client, {
  methods: [payer.channel({ commitmentKey, allowedChannels: [channel], network: network.id })],
})

const call = () => agentClient.callTool({ name: 'fx_quote', arguments: { pair: 'XLM/USD' } })

const PAID_CALLS = 3
for (let i = 0; i < PAID_CALLS; i++) {
  const result = await call()
  assert.ok(result.receipt, 'paid call returned no receipt')
}
const price = BigInt(toBaseUnits(PRICE, 7))
const afterCalls = await getLatestCommitment({ store, channel })
assert.equal(afterCalls?.amount, price * BigInt(PAID_CALLS))
log(`${PAID_CALLS} paid calls, cumulative voucher ${afterCalls?.amount} stroops, no transactions`)

// 4. Gateway settles without closing the channel.
const settleTx = await settle(chain, gateway, channel, afterCalls!)
const settled = await getChannelState({ channel, network: network.id, rpcUrl: network.rpcUrl })
assert.equal(settled.withdrawn, afterCalls!.amount)
assert.equal(settled.closeEffectiveAtLedger, null)
log(`settled ${settled.withdrawn} stroops (${settleTx})`)

// 5. One more paid call, then the agent starts a unilateral close.
assert.ok((await call()).receipt)
const owed = (await getLatestCommitment({ store, channel }))!.amount
const closeStartTx = await closeStart(chain, agent, channel)
log(`agent started a unilateral close (${closeStartTx})`)

// The next call is refused (-32043), and the on-chain check fires the dispute handler.
const refused = await call()
assert.equal(refused.isError, true)
assert.equal(refused.receipt, undefined)
assert.ok(disputeClose, 'dispute was not detected')
const closeTx = await disputeClose
assert.ok(closeTx, 'gateway did not close the disputed channel')

const closed = await getChannelState({ channel, network: network.id, rpcUrl: network.rpcUrl })
assert.equal(closed.withdrawn, owed)
assert.equal(closed.balance, 0n)
log(`gateway closed with the latest voucher: ${closed.withdrawn} stroops collected (${closeTx})`)

await client.close()

// 6. RPC facts the indexer and the guardian depend on.
const checks = await rpcChecks(chain)
log(`rpc: ${JSON.stringify(checks)}`)

await writeDeployment({
  ...deployment,
  updatedAt: new Date().toISOString(),
  e2e: {
    channel,
    paidCalls: PAID_CALLS + 1,
    collected: closed.withdrawn.toString(),
    txs: { open: opened.txHash, settle: settleTx, closeStart: closeStartTx, close: closeTx },
    rpc: checks,
    ranAt: new Date().toISOString(),
  },
})
log('passed')

async function rpcChecks({ server }: Chain) {
  const health = await server.getHealth()

  const first = await server.getLatestLedger()
  await sleep(10_000)
  const second = await server.getLatestLedger()
  const secondsPerLedger = 10 / Math.max(1, second.sequence - first.sequence)

  // Can the indexer discover channels by event topic alone, without contract ids?
  const events = await server.getEvents({
    startLedger: Math.max(health.oldestLedger, opened.ledger),
    filters: [{ type: 'contract', topics: [[xdr.ScVal.scvSymbol('open').toXDR('base64')]] }],
    limit: 100,
  })
  const discoversByTopic = events.events.some((e) => e.contractId?.contractId() === channel)

  return {
    ledgerRetentionWindow: health.ledgerRetentionWindow,
    secondsPerLedger: Number(secondsPerLedger.toFixed(2)),
    discoversByTopic,
  }
}
