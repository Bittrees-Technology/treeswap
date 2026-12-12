# Closed swap validation

The public bridge remains a simulation. This harness never uses direct sends, a fork, a deployed BIT token or a public network. It grants no funding or release authority.

## Run from the repository root

Use the locked dependencies and Node 22.22.0 or a compatible newer Node. Use fresh output directories. Run the happy and adversarial agents in separate processes.

```sh
node scripts/run-swap-validation-agent.mjs --dry-run --environment regtest --direction both --runs 10 --evidence-dir outputs/happy
node scripts/run-swap-validation-agent.mjs --dry-run --fault all --evidence-dir outputs/faults
node --test tests/swap-validation-agent.test.mjs tests/invoice-policy.test.mjs
```

Directions are `bit-to-lightning`, `lightning-to-bit` and `both` (default). Runs are per direction and scenario, numbered from `--index` through 100 at most. A single fault name selects one case. Only `regtest` is accepted. Dry runs require neither Docker nor Foundry.

For actual local settlement use a clean checkout, Docker Compose, the [lab prerequisites](../infra/regtest/lab.sh), jq, OpenSSL, xxd, Forge and Anvil. Use a dedicated fresh lab with no other users. The two directions assign different roles to Alice and Bob, so both consume Alice's outbound liquidity. Twenty payments require 200,000 sats plus reserve. The command starts the existing lab and leaves it running.

```sh
forge test
bash scripts/run-escrow-reorg-smoke.sh
bash scripts/run-coordinator-evm-smoke.sh
TREESWAP_ALLOW_REGTEST=1 node scripts/run-swap-validation-agent.mjs --environment regtest --direction both --runs 10 --evidence-dir outputs/regtest
```

## What is exercised

Two local signers compete in the received RFQ book. The user signs the selected terms and exact invoice commitment. The agent checks the BOLT 11 signature, network, payee, amount, hash and timing, then persists signed contract calldata in a per-run SQLite coordinator. Dry runs use seeded wallets, a logical clock, signed fixture invoices and simulated ledger movements. Restart tests close and reopen SQLite. An ambiguous dispatch must reconcile by lookup without a second payment.

Real runs use `lab.sh up`, the existing signed adapters, coordinator action runner, mock BIT and gate, sealed hash registry and both TreeSwap escrows on a fresh loopback Anvil chain (31337). The agent submits the bound calldata, observes twelve blocks, pays a standard invoice or settles an accepted hold, verifies the payment proof, claims and reads balances. Anvil finality and competing solvers are local fixtures. There is no independent provider or production solver proof.

| Dry injection | Required terminal state |
| --- | --- |
| `quote-expired`, `invoice-amount`, `invoice-payee`, `cancel-quote`, `cancel-invoice`, `insufficient-capacity`, `fee-on-transfer`, `duplicate-payment-hash`, `duplicate-nonce`, `disk-full`, `crash-fence` | `failed-safe` before a new settlement |
| `withheld-preimage`, `reorg-before-authorization`, `reorg-after-authorization`, `token-pause`, `refund-boundary`, `provider-disagreement`, `monitor-halt` | `refunded` at the deadline with no payment |
| `restart-before-dispatch`, `restart-after-dispatch`, `ambiguous-response`, `reorg-after-claim` | `claimed` exactly once after recovery |

The matrix injects observations, including a SQLite write error, an occupied crash fence, restored token service and canonical recovery. It does not fill a disk, mine real reorgs or prove loss recovery after a confirmed payment. Foundry and the smoke scripts independently exercise contract boundaries. A persistent halt, unknown result or unresolved balance cannot pass. Inspect failed real runs and the retained `infra/regtest/.state/validation-*` coordinator before recovery. Never retry a payment blindly or remove an unexplained lock.

## Evidence and replay

Keep the directory intact. `campaign.json` identifies the mode, source, dirty flag, Node version, result and exact replay command for each record. Use the same clean commit and a fresh destination. Dry records repeat byte for byte. Real replays create fresh wallets, invoices and timestamps. An incomplete campaign or a dirty tree is unsuitable for release evidence.

Each mode-prefixed run file follows [treeswap.validation-run.v1](audits/2026-12-12/FUNDING_AND_VALIDATION.md) exactly. Both modes name the target environment `regtest`. The quote digest is the selected EIP-712 offer hash. Amounts are gross 100 BIT, quoted 1 BIT fee and 10,000 sats. The sending wallet starts with the principal, the recipient and collector start empty. The agent checks all BIT accounts, zero escrow, both Lightning deltas and no nonterminal coordinator rows after reopening. Lightning balance means sats delivered during this swap. Fees apply only on claim. Only hashes and public terms enter evidence. Keep lab credentials, SQLite and child output private.

## CI and release

`.github/workflows/swap-validation.yml` runs both dry campaigns on pull requests. The 02:17 UTC nightly job requires repository variable `TREESWAP_ALLOW_REGTEST=1` and an approved Docker runner within the existing spending controls. It reports scheduled failures in a deduplicated issue. Pull requests have read-only permissions. No schedule is enabled by local execution.

For each release candidate, rerun both campaigns and execute this UI pass on that clean source with an existing Playwright and matching Chromium installation available to Node. It serves the compiled worker in memory, blocks external requests and checks both quote selections, cancellation at both confirmations and the completed simulations. Retain its output separately.

```sh
npm run build && node scripts/run-swap-validation-ui.mjs
```
