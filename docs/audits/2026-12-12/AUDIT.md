# TreeSwap audit — 2026-12-12

Status: engineering audit of the public repository and live prototype. This is not an independent security review and does not authorize real funds.

Audited source: `bobofbuilding/treeswap` at `ec9caf18c615638836c44f6b47fd0547c83ff524` (committed 2026-11-25T07:07:30Z), plus the working branch `audit/2026-12-12` created for this pass.

Live surface: https://treeswap.bittrees.org (Vercel project `bittrees-tech/treeswap`, latest production deployment 17 days old at the start of this audit).

## 1. What was checked

- Repository shape, history, branches, issues, pull requests, and hosted CI.
- `app/`, `lib/`, `shared/`, `worker/`, `contracts/`, `infra/`, `scripts/`, `tests/`, and `docs/`.
- Local lint, typecheck, application tests, Solidity tests, both production builds, and dependency audits.
- Vercel project definition, production aliases, and live HTTP response.
- Bittrees project catalog and MCP source registration.
- Funding and payout rails available in the Bittrees ecosystem.

Not performed: external penetration test, formal verification, independent contract review, independent provider/reviewer evidence, deployed testnet campaign, or a funded transaction. Those remain release gates.

## 2. Snapshot

| Area | Count / result |
| --- | --- |
| Application, library, contract, test, script, and infra lines | ~150,215 |
| Documentation files | 82 |
| Test files | 133 |
| Solidity contracts | 19 files across 5 contracts and test/fuzz suites |
| Operational scripts | 79 |
| Application tests | 925 total, 924 pass, 1 intentional runtime-only skip |
| Solidity tests | 69 pass |
| Lint | pass |
| TypeScript | pass |
| `npm run vercel-build` | pass |
| Live `https://treeswap.bittrees.org` | HTTP 200 |
| Open issue | #74 production rollout and external evidence |
| Open pull request | #176, conflicting and superseded |
| Hosted CI on `main` | **failing** at `ec9caf1` |

## 3. What is built

TreeSwap is substantially more complete than a typical prototype. The repository contains:

- A Next.js product surface for invoice-first Lightning/BIT previews, competing solver quotes, a hash-locked settlement walkthrough, a two-sided inventory planner, direct BIT and Lightning sends, SIWE account login, and optional email preferences.
- Immutable, direction-separated BIT escrow contracts with signed solver quotes, beneficiary binding, fee and exposure caps, ordered deadlines, payment-hash and nonce replay protection, pause handling, and a Foundry suite.
- A blind RFQ path with signed offers, deterministic received-set policy, authenticated multipath delivery, quote ingress, one-use selection-to-reservation handoff, selected-solver finalization, and restart policy.
- A persistent coordinator with active and recovery execution supervisors, one-dispatch Lightning outbox, EVM claim outbox, loss and rotation runbooks, and fail-closed recovery.
- Isolated LND invoice/payer adapters with exact-role credentials, TLS pinning, hold invoices, directional capacity, daily caps, credential rotation, force-close recovery, and chain-progress guards.
- A large evidence pipeline for BIT observations, provider handoff, independent review, deployment promotion, closed Sepolia deployment, service isolation, operational readiness, release approval, activation, retention custody, and public-testnet campaigns.
- Account storage, monitoring, backup/restore, and scheduled maintenance boundaries.
- Wallet-session routes, SIWE edge, abuse ledger, one-shot browser wallet dispatch, and D1 session reading.
- Strong browser security headers and a strict content security policy.

The bridge itself remains a simulation. Direct sends move real funds only after a second review and explicit wallet confirmation, and they bypass solver, liquidity, fee, and swap protections.

## 4. Verification results

### Before remediation

- `npm audit --omit=dev --audit-level=moderate`: 3 vulnerabilities (1 moderate, 2 high) — `next` and `ws` through `ethers`.
- `npm audit --audit-level=high`: 23 vulnerabilities (2 critical, 5 high, 16 moderate).
- Critical: `react-server-dom-webpack` 19.2.8, unauthenticated RCE in React Server Components (GHSA-xqc2-xf4c-x3h3).
- Critical: `cross-spawn` 7.0.0–7.1.0, Windows command injection (development chain).
- High: `ws` memory-exhaustion DoS, `@cloudflare/vite-plugin`, `wrangler`, `miniflare`, and `ethers`.
- Hosted CI failed at the production audit step in run `45565793462`.

### After remediation on `audit/2026-12-12`

- `npm audit --omit=dev --audit-level=moderate`: **0 vulnerabilities**.
- `npm audit --audit-level=high`: **0 high or critical**, 8 moderate development-only findings.
- `npm test`: 924 pass, 1 skip, 0 fail.
- `forge test`: 69 pass.
- `npm run lint`: pass.
- `npx tsc --noEmit`: pass.
- `npm run vercel-build`: pass.

Changes: `next` 16.4.3 → 16.5.1, `react`/`react-dom`/`react-server-dom-webpack` 19.2.8 → 19.3.1, `eslint-config-next` 16.3.4 → 16.5.1, `vinext` 1.0.0-beta.7 → 1.4.8, `@vitejs/plugin-rsc` 0.5.34 → 0.5.41, `@cloudflare/vite-plugin` 1.65.0 → 1.72.2, `wrangler` 4.154.0 → 4.173.1, and a `ws` 8.23.2 override. `npm audit fix` raised `cross-spawn` past the vulnerable range.

## 5. Findings

Severity reflects engineering risk to the prototype and release path. It is not a formal CVSS score.

| ID | Severity | Finding | Evidence | Disposition |
| --- | --- | --- | --- | --- |
| A-01 | Critical | Production React Server Components package had an unauthenticated RCE advisory | `react-server-dom-webpack@19.2.8`; GHSA-xqc2-xf4c-x3h3 | **Fixed on branch**, needs merge and production deploy |
| A-02 | High | Production audit failed and `main` CI was red | CI run `45565793462`; 3 production advisories before remediation | **Fixed on branch**, needs merge and hosted CI confirmation |
| A-03 | High | Live production runs the vulnerable dependency set | Vercel production deployment is 17 days old at commit `ec9caf1` | **Deploy after merge** |
| A-04 | High | No independent provider, reviewer, testnet, or funded-beta evidence | Issue #74; `docs/PRODUCTION_READINESS.md`; `docs/LAUNCH_CHECKLIST.md` | External workstream; cannot be manufactured by code |
| A-05 | High | The bridge is still a simulation; no real swap can execute | `README.md` security status; `app/page.tsx` demo offers and simulated intent | Expected product boundary; do not market as live |
| A-06 | Medium | Repository is not published under the Bittrees Technology organization | `Bittrees-Technology/treeswap` returns not found | Create mirror and push |
| A-07 | Medium | Repository has no Bittrees project manifest and is absent from the MCP catalog and CryptoDirectory | No `bittrees.project.json`; `mcp/data/catalog-sources.json` lists only `mcp` and `agent`; `cd.bittrees.org` has no TreeSwap entry | Add manifest and catalog source PR |
| A-08 | Medium | Canonical, Open Graph, and schema URLs point at `treeswap.vercel.app` rather than `treeswap.bittrees.org` | Live HTML metadata and JSON-LD | Fix canonical origin and metadata |
| A-09 | Medium | `/api/health` returns the 404 page | Live request | Add a real health route or stop citing it as health evidence |
| A-10 | Medium | Pull request #176 is conflicting and superseded | `mergeable: CONFLICTING`; older dependency versions | Close or replace with the audited branch |
| A-11 | Medium | Eight moderate development-only advisories remain | `vinext`/`@vercel/og`/`satori`, `terser`, `esbuild`, TypeScript ESLint chain | Track upstream; do not weaken the audit gate |
| A-12 | Medium | No automated end-to-end swap validation agent | Tests and smoke scripts exist, but no recurring both-direction product agent | Build the agent described in `FUNDING_AND_VALIDATION.md` |
| A-13 | Medium | No integrated funding and payout rail for this workstream | Bounties supports ERC20 escrow and a BIT preset; no Lightning payout path | Use a two-asset milestone plan |
| A-14 | Low | Vercel runs Node 24.x while CI pins 22.22.0 | Vercel project settings; `ci.yml`; `engines` allows `>=22.16.0` | Standardize or document the supported runtime |
| A-15 | Low | Live app has no application-level uptime or error monitor separate from the protocol monitors | No Vercel monitor configured in this audit | Add uptime/error alerting before funded beta |
| A-16 | Low | Documentation is large and partly historical; some checkpoints predate the current commit | 82 docs; many dated evidence entries | Keep the launch checklist as the source of truth |

## 6. Security review notes

Positive controls observed:

- Strict CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, restrictive permissions policy, and no-referrer policy.
- No committed production private keys, macaroons, mnemonics, or RPC URLs found in application or library code. Credentials are read from files or environment variables.
- Exact own-enumerable data snapshots, prototype checks, bounded parsing, and fail-closed validation are used extensively in the policy and evidence layers.
- Escrow contracts use a reentrancy guard, exact balance-delta checks, direction-specific EIP-712 type hashes, payment-hash and nonce single use, and immutable beneficiaries.
- The BOLT 11 decoder is independent and includes feature, signature, tag, and expiry validation.
- The repository documents its own limits honestly and repeatedly states that it is unaudited and not ready for real funds.

Limitations of this audit:

- No line-by-line review of all 150k lines.
- No formal verification or symbolic execution.
- No independent review of the contracts, Lightning adapters, coordinator, or evidence pipeline.
- No live testnet or mainnet transaction.
- No review of Vercel account, DNS, GitHub organization, or key custody.

## 7. Release gate status

| Gate | Status |
| --- | --- |
| Public prototype | Complete |
| Dependency and supply-chain hygiene | Improved; branch is clean of high/critical advisories, pending merge and CI |
| Independent BIT observation and review | Blocked on external providers and reviewers |
| Closed Sepolia deployment | Blocked on reviewed wallets, signers, providers, and receipts |
| Private service operation | Blocked on deployed relays, solvers, adapters, monitors, and paging |
| Public-testnet campaign | Not started; requires seven days and twenty selected swaps per solver |
| Tiny funded beta | Not authorized |
| Bittrees publication | In progress in this pass |
| Automated swap validation agent | Not built |

## 8. Bottom line

The repository is a mature, unusually well-documented prototype with strong local tests and a credible security posture for an unaudited system. The immediate engineering defect was supply-chain hygiene, including a critical RSC advisory and a red `main` CI. That is fixed on `audit/2026-12-12` and needs to be merged, verified in hosted CI, and deployed.

The product is not ready for real funds. The remaining blockers are external evidence and independent operation, not missing application code. The fastest honest path is:

1. Merge and deploy the dependency remediation.
2. Publish the repository under Bittrees Technology with a project manifest and catalog entry.
3. Stand up the autonomous both-direction swap validation agent against the closed test environment.
4. Execute the issue #74 evidence chain in order.
5. Fund only the milestones that produce retained, independently checkable evidence.
