# TreeSwap funding and validation design — 2026-12-12

This document defines how to fund the delegated work with Lightning BTC and BIT, how completion is judged, and how an AI agent validates the product by swapping in both directions.

It is a plan. It does not move funds, open the protocol gate, or authorize mainnet exposure.

## 1. Funding model

Use a two-asset milestone escrow:

- **BIT** is escrowed through the Bittrees Bounties ERC20 escrow. Bounties supports exact base-unit accounting, milestone funding, provider binding, evidence digests, and release or refund. Its curated presets include BIT.
- **Lightning BTC** is paid against a BOLT 11 invoice after the same milestone is accepted. The invoice, payment hash, preimage, amount, and timestamp are retained as payout evidence.
- Do not custody both assets in one hot wallet. Use a 2-of-3 multisig or the Bounties escrow for BIT and a separate Lightning node or managed account for BTC.

Why not put BTC in the Bounties escrow: Bounties is ERC20-only. Wrapped BTC is a bridge risk and is not the same asset as Lightning BTC. Keep the BTC leg native and settle it at acceptance.

### Milestone schedule

Percentages are of the agreed program budget. The owner sets the absolute amounts. A milestone is payable only when its acceptance evidence is merged and independently checked.

| Milestone | Workstream | Deliverable | BIT share | BTC share |
| --- | --- | --- | --- | --- |
| M0 | 0 | Dependency remediation, manifest, org mirror, Vercel deploy, catalog PR | 10% | 10% |
| M1 | 1 | Supply-chain hardening, green CI, SBOM, stale PR closed | 10% | 10% |
| M2 | 2 | Bittrees catalog listing, metadata and health fixes, release runbook | 10% | 10% |
| M3 | 3 | Autonomous both-direction swap agent with ten passes per direction | 20% | 20% |
| M4 | 4 | Closed Sepolia evidence chain, independent providers and reviewers | 15% | 15% |
| M5 | 5 | Private service operation, monitoring, backups, paging drills | 15% | 15% |
| M6 | 6 | Seven-day public-testnet campaign and final zero-liability gate | 15% | 15% |
| M7 | 7 | Tiny funded beta release record and five-role signatures | 5% | 5% |

Suggested sequencing of payment:

1. Fund M0–M2 BIT in escrow up front, or fund each milestone sequentially.
2. Fund M3 after M0–M2 are accepted.
3. Fund M4–M6 only after the prior milestone's retained evidence is reviewed.
4. Hold M7 until the funded beta is separately authorized.

### Completion definition

A milestone is complete only when all of these are true:

- The pull request is merged into `main`.
- Hosted CI is green on the merged commit.
- The acceptance artifact is attached and independently reproducible.
- No new high or critical advisory, secret, or failing gate was introduced.
- The reviewer signs the exact commit and artifact digest.
- For M3 and later, the evidence record is secret-free and names the exact source commit, environment, amounts, and terminal state.

A merged pull request without retained evidence is not completion. A demo video is not completion. A local test run is not external evidence.

### Payout mechanics

BIT:

1. The requester creates a Bounties engagement with the exact scope, milestones, deadlines, provider, and acceptance evidence location.
2. The requester funds the matching escrow.
3. The provider submits evidence and the requester accepts the milestone.
4. The escrow releases BIT to the provider, or refunds it on timeout under the contract rules.

Lightning BTC:

1. The provider issues a BOLT 11 invoice for the exact milestone amount.
2. The requester verifies the payee, amount, expiry, and payment hash.
3. The requester pays the invoice and retains the preimage and wallet receipt.
4. The payout record binds the invoice digest to the accepted milestone and commit.

### Controls

- Use testnet BIT and regtest or signet Lightning until the funded-beta gate is signed.
- Never reuse a production key or macaroon for the agent.
- Cap each milestone and each day.
- Keep the escrow and Lightning wallet in separate trust domains.
- Require two approvers for any release above the tiny-beta cap.
- Stop funding immediately if a milestone introduces an unreconciled liability or a gate bypass.

## 2. Autonomous swap validation agent

### Goal

Prove that the product performs real, repeatable swaps in both directions and fails safely when something goes wrong. The agent is a test harness and a product validator, not a market maker.

### Two agents

- **Happy-path agent**: performs BIT → Lightning and Lightning → BIT swaps end to end, repeatedly, and records the result.
- **Adversarial agent**: injects faults around the happy path and asserts the documented terminal state.

Run them as separate processes so a fault in one does not hide a success in the other.

### Architecture

```
┌────────────────────┐      ┌─────────────────────┐      ┌──────────────────┐
│ Browser/UI driver  │─────▶│ TreeSwap web build  │─────▶│ RFQ / solver     │
│ (Playwright)       │      │ (exact commit)      │      │ simulator        │
└─────────┬──────────┘      └──────────┬──────────┘      └────────┬─────────┘
          │                            │                          │
          │                            ▼                          ▼
          │                  ┌─────────────────────┐      ┌──────────────────┐
          └─────────────────▶│ Coordinator         │◀────▶│ LND regtest      │
                             │ (durable state)     │      │ invoice + payer  │
                             └──────────┬──────────┘      └──────────────────┘
                                        │
                                        ▼
                             ┌─────────────────────┐
                             │ EVM escrow + BIT    │
                             │ (Anvil / Sepolia)   │
                             └──────────┬──────────┘
                                        │
                                        ▼
                             ┌─────────────────────┐
                             │ Evidence recorder   │
                             │ (secret-free JSON)  │
                             └─────────────────────┘
```

### Reuse the existing stack

- `infra/regtest/lab.sh` for the two-node Lightning lab.
- `infra/coordinator/` for the coordinator and outbox.
- `contracts/` and the Foundry tests for escrow behavior.
- `lib/bolt11.mjs` and `lib/invoice-policy.mjs` for invoice checks.
- `scripts/run-*.sh` for the existing smoke campaigns.
- The existing browser components for the UI pass.

Do not build a second Lightning or escrow implementation.

### Run loop

For each direction:

1. Select a fresh wallet and a fresh payment hash.
2. Request competing quotes and select one.
3. Sign the exact quote and confirm the exact invoice.
4. Open the escrow or create the hold invoice as the direction requires.
5. Pay or settle the Lightning leg.
6. Claim or refund the BIT leg.
7. Reconcile the escrow, coordinator, Lightning, and wallet balances.
8. Write the evidence record.
9. Assert that no settlement is nonterminal and no balance is unexplained.

### Evidence record

```json
{
  "schema": "treeswap.validation-run.v1",
  "runId": "uuid",
  "sourceCommit": "40-hex",
  "environment": "regtest|signet|sepolia",
  "direction": "bit-to-lightning|lightning-to-bit",
  "startedAt": "ISO-8601",
  "endedAt": "ISO-8601",
  "amounts": {
    "bitWei": "integer-string",
    "lightningSats": "integer-string",
    "feeBitWei": "integer-string"
  },
  "quoteDigest": "0x...",
  "invoiceDigest": "0x...",
  "paymentHash": "0x...",
  "transitions": ["quoted", "reserved", "escrowed", "paid", "claimed"],
  "finalState": "claimed|refunded|failed-safe",
  "balances": {
    "userBitWei": "integer-string",
    "escrowBitWei": "integer-string",
    "solverBitWei": "integer-string",
    "lightningSats": "integer-string"
  },
  "checks": [
    { "name": "no-nonterminal-settlement", "pass": true },
    { "name": "exact-balance-reconciliation", "pass": true }
  ],
  "secretsIncluded": false
}
```

### Fault matrix

The adversarial agent must cover at least:

- Quote expiry before selection.
- Invoice amount or payee mismatch.
- User cancellation at each confirmation.
- Coordinator restart before and after dispatch.
- Ambiguous Lightning response and recovery.
- Solver withholding the preimage.
- Solver insolvency or insufficient directional capacity.
- EVM reorg before authorization, after authorization, and after claim.
- Token pause during an open swap.
- Fee-on-transfer token behavior.
- Duplicate payment hash and duplicate nonce.
- Refund at the exact deadline boundary.
- Provider disagreement and monitor halt.
- Disk full and crash-fence behavior for the abuse ledger.

### Acceptance

- Ten consecutive happy-path runs in each direction.
- Zero nonterminal settlements and zero unexplained balances.
- Every fault produces the documented terminal state with evidence.
- A regression opens a GitHub issue automatically.
- The exact commands and environment are recorded so a human can reproduce one run.
- The agent never uses mainnet funds.

### Scheduling

- Run on every pull request against the closed local environment.
- Run nightly against the closed testnet once it exists.
- Run before every release candidate.
- Publish an aggregate dashboard with pass rate, median completion time, and halt history.

## 3. What the agent does not prove

- It does not prove organizational independence.
- It does not replace an external security review.
- It does not prove that the price is fair.
- It does not authorize mainnet funds.
- It does not make the bridge a live product.

Those remain the gates in issue #74 and `docs/PRODUCTION_READINESS.md`.
