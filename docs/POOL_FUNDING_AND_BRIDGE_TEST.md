# Pool funding and bridge testing

Status: the funded local bridge test passes in both directions. Real BIT and real Lightning funding are the remaining manual step.

The bridge is still a simulation in the public web app. This document is about the solver-owned inventory that backs a bridge test: BIT in the `TreeSwapBitVault` and BTC in an LND channel. There is no public LP pool, LP share, yield, or shared claim.

## What is funded

| Side | Asset | Where it lives | Funding action |
| --- | --- | --- | --- |
| BIT | Bittrees BIT on Ethereum | Solver's segregated `TreeSwapBitVault` balance | `approve(vault, amount)` then `vault.deposit(amount)` |
| Lightning | BTC | Solver's LND node and channel | `lncli connect` then `lncli openchannel --local_amt ...` |

The solver's spendable inventory is:

```text
available BIT = deposited BIT - locked BIT

outbound Lightning = min(
  operator budget,
  spendable local channel balance - channel reserve,
  daily limit remaining
) - accepted outbound commitments
```

Keep the BIT vault and Lightning node in separate trust domains. Do not deposit public funds.

## Funded local bridge test (already passing)

This runs the real BIT proxy from an Ethereum mainnet fork at the pinned block, funds a solver vault with real BIT through an impersonated holder, and uses the local two-node LND lab for Lightning. No real funds move.

```sh
export MAINNET_RPC_URL=https://ethereum-rpc.publicnode.com
npm run test:bridge
```

The underlying command is:

```sh
MAINNET_RPC_URL=... bash scripts/run-live-bit-cross-chain-deadline-smoke.sh
```

Result on 2026-12-12:

- BIT → Lightning paid only after 12 EVM confirmations and claimed before refund.
- Lightning → BIT used the actual escrow, the 24-block HTLC cutoff preceded refund, and claim/refund boundaries stayed mutually exclusive.
- Evidence digest: `0x2971e39fe254d86702d449224f419d1fe1faa73181f97431fcbd14beb3a616c2`.
- Pinned fork block `25788856`, hash `0xf327faf6fee57fdf66e5973d19364e662da009ba266ab32899e242a2b22aef89`.
- BIT proxy `0x57A447E4d5e18A9423408C365963A73F08B9d18C`, `BIT` / `18` / unpaused.

This is local fork evidence. It does not prove public testnet, independent providers, production solvers, or real Lightning liquidity.

## Live pool funding

### 1. Prepare the config

```sh
cp pool.config.example.json pool.config.json
```

Fill in:

- `chain.id` and `chain.rpcUrlEnv`.
- `bit.token`, `bit.vault`, `bit.gate`, `bit.solver`, `bit.amountWei`.
- `lightning.network`, `peerPubkey`, `peerHost`, `localAmountSats`, `pushAmountSats`, `feeRateSatPerVbyte`.
- `caps.maxSwapBitWei`, `caps.maxEpochBitWei`, `caps.dailySats`.

The token must be the canonical BIT proxy. The vault and gate must be the reviewed deployment for the same chain. Never point the config at an unreviewed clone.

### 2. Generate the exact unsigned plan

```sh
npm run fund:pools -- --config pool.config.json
```

The plan contains:

- `approve` calldata for the exact BIT amount.
- `deposit` calldata for the exact BIT amount.
- `lncli connect` and `lncli openchannel` commands for the exact channel.

It deliberately has `fundingAuthorization: false` and `requiresHumanSignature: true`. It does not sign or broadcast.

### 3. Fund both sides

BIT:

1. Review the token, vault, gate, solver, and amount.
2. Sign and broadcast the `approve` transaction from the solver wallet.
3. Sign and broadcast the `deposit` transaction from the solver wallet.
4. Wait for the configured finality threshold.

Lightning:

1. Connect the solver node to the peer.
2. Open the private channel with the configured local and push amounts.
3. Wait for the channel to become active.
4. Confirm the spendable local balance covers the caps plus channel reserve.

### 4. Check readiness

```sh
npm run check:pools -- --config pool.config.json --lnd-cli lncli
```

The checker verifies:

- RPC chain ID.
- BIT token code, symbol, decimals, pause state.
- Vault code and `vault.BIT() == token`.
- Solver BIT balance and allowance.
- `availableBalance(solver)` and `accountedBalance()`.
- Gate state.
- LND sync, active channels, local and remote balances.
- Configured caps against actual inventory.

It reports `readyToFund` and `readyToTest` separately. Funding can be safe while `readyToTest` is still false because the gate is closed.

### 5. Run the bridge test

```sh
node scripts/run-bridge-test.mjs --environment live --config pool.config.json --lnd-cli lncli
```

This is a read-only preflight in this build. It prints the remaining funding gaps and refuses to move funds. Live swap execution against a real deployment requires the deployed solver adapter, reviewed release record, and funded caps.

For the fully automated funded test that already works, use the fork command above. For the mock-BIT regtest fault campaign:

```sh
npm run test:bridge:local
```

## Safety

- Keep the open gate closed until the reviewed activation record is signed.
- Fund only operator-owned inventory.
- Use tiny caps for the first test.
- Stop new quotes if BIT pauses, the proxy changes, vault liabilities do not reconcile, the node is unsynced, capacity is stale, or a credential may be compromised.
- Stopping new quotes must not block claims, refunds, or withdrawals.
- Do not put public LP deposits, yield, or shared claims into this path.

## What this does not prove

- Independent BIT providers or reviewers.
- Public-testnet finality.
- Independently operated solvers or relays.
- Real Lightning routing liquidity or channel reserve behavior.
- Production key custody, monitoring, paging, or incident response.
- A funded beta or mainnet authorization.

Those remain the gates in issue #74 and `docs/PRODUCTION_READINESS.md`.
