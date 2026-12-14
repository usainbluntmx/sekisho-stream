# Sekisho Stream

Pay-per-call MCP tools over Stellar payment channels.

An agent deposits once into a one-way payment channel, then pays for each MCP
tool call with an off-chain voucher (a signed cumulative amount). The gateway
verifies the voucher before forwarding the call and settles on chain when it
chooses. No transaction per call, no fee per call.

Built for Stellar Hacks: Full Orbit. **Testnet only**: the channel contract is
unaudited.

## Status

Work in progress. What runs today:

| Piece | State |
|---|---|
| `contracts/` | Channel + factory contracts, built on soroban-sdk 30, upstream tests passing |
| `packages/core` | Network config, transaction helpers, factory deploy, open / settle / close_start |
| `scripts/e2e.ts` | Full session against a live network: open → paid MCP calls → settle → dispute → close |
| Gateway, client bridge, Guardian, MPPScan | Next |

## How it works

1. The agent opens a channel through the factory: token, deposit, its ed25519
   commitment key, the gateway as recipient, and a refund waiting period.
2. Each `tools/call` without payment gets an MCP payment challenge
   (`-32042`). The client signs a voucher for the new cumulative amount and
   retries with the credential in `_meta`.
3. The gateway checks the signature against the key stored in the channel
   contract, records the voucher and returns the result with a receipt.
4. The gateway calls `settle` whenever it wants to collect, without closing.
5. If the agent calls `close_start`, the next on-chain check catches it and
   the gateway closes with its latest voucher before the refund window opens.

Payments use the MPP `stellar/channel` method from
[`@stellar/mpp`](https://github.com/stellar/stellar-mpp-sdk) and
[`mppx`](https://www.npmjs.com/package/mppx)'s MCP transport.

## Requirements

- Node.js ≥ 22.23.4 and pnpm 10
- Rust (stable) with the `wasm32v1-none` target
- Stellar CLI 30.0.1
- Docker, for the local network

## Run it

```sh
pnpm install
pnpm contracts:test        # build the contracts and run their tests
pnpm typecheck && pnpm test
```

Against a private local network (Protocol 30, runs in Docker):

```sh
pnpm localnet              # stellar/quickstart + a TLS front on :8443
pnpm localnet:e2e
pnpm localnet:down
```

Against testnet:

```sh
pnpm e2e                   # deploys the factory on first run
```

Test keys are created in `.keys/<network>/` (git-ignored) and funded by
friendbot. Deployed contract ids and transaction hashes are written to
`deployments/<network>.json`.

## Version choices

- `@stellar/mpp` is pinned to commit `59a6c8d` of its GitHub repository. The
  latest npm release (0.7.1) depends on `@stellar/stellar-sdk` 15, which cannot
  decode Protocol 30 ledger headers, so channel state reads fail on testnet.
  The SDK changelog documents this; the fix is not published to npm yet.
- `@stellar/stellar-sdk` 17.4.0, `mppx` 0.13.4 and `viem` 2.57.3 match the
  versions in that commit's lockfile.
- The local network uses the testnet passphrase so the SDK's `stellar:testnet`
  settings apply unchanged, and sits behind Caddy because the SDK only accepts
  https RPC URLs.

## Credits

`contracts/channel` and `contracts/channel-factory` come from
[stellar-experimental/one-way-channel](https://github.com/stellar-experimental/one-way-channel)
(Apache-2.0). See [NOTICE](NOTICE).

Sekisho started as an x402 project on Avalanche. This repository is a new
codebase written for this hackathon; only the name is reused.
