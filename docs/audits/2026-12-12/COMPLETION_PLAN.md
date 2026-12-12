# TreeSwap completion plan — 2026-12-12

Purpose: convert the audit into ordered, delegated work with explicit acceptance criteria, funding milestones, and release boundaries.

Model assignment: GPT-6.3-Astra through the local Codex harness (`codex exec`). The request named "aster 5.3"; no 5.3 Astra model is installed or exposed by the current Codex/OpenCode catalogs. The closest and newest Astra is `gpt-6.3-astra`, so that is the assigned model. If a 5.3 endpoint is later provisioned, only the `-m` flag needs to change.

## Operating rules for every workstream

- Work on a named branch; open a pull request; do not push directly to `main` except the publication commit explicitly authorized here.
- Run `npm run lint`, `npx tsc --noEmit`, `npm test`, `forge test`, `npm run vercel-build`, `npm audit --omit=dev --audit-level=moderate`, and `npm audit --audit-level=high` before asking for review.
- Do not weaken an audit gate, remove a test, skip a check, or suppress an advisory to make CI green.
- Do not move funds, deploy mainnet contracts, open the protocol gate, or publish a funding authorization.
- Do not commit secrets, RPC URLs, macaroons, private keys, invoices, or preimages.
- Attach retained evidence to the pull request or release record. A passing local command is not external evidence.
- Keep the bridge simulation boundary explicit in every user-facing change.

## Workstream 0 — Secure and publish the current tree

Owner: this session, then Astra for follow-up.

Scope:

- Dependency remediation already prepared on `audit/2026-12-12`.
- Add `bittrees.project.json`.
- Add a real health endpoint or remove the dead health citation.
- Fix canonical and Open Graph origin to `https://treeswap.bittrees.org`.
- Merge to `main`, push to `bobofbuilding/treeswap`, mirror to `Bittrees-Technology/treeswap`.
- Deploy the exact merged commit to Vercel production and verify both aliases.
- Add TreeSwap to the Bittrees MCP catalog source list through a reviewed pull request.

Acceptance:

- Hosted CI green on the merged commit.
- `npm audit --omit=dev --audit-level=moderate` returns zero vulnerabilities.
- No high or critical advisories in the full audit.
- `https://treeswap.bittrees.org` and `https://treeswap.vercel.app` return HTTP 200 on the same deployment.
- `https://treeswap.bittrees.org/api/health` returns a bounded JSON health record or the route is removed from evidence.
- `Bittrees-Technology/treeswap` exists and points at the same source.
- MCP catalog pull request is open with the manifest and source entry.
- Issue #176 is closed or explicitly superseded.

Funding milestone: M0.

## Workstream 1 — Supply chain and CI hardening

Owner: Astra session 1.

Scope:

- Resolve or document the eight remaining moderate development-only advisories.
- Replace or rebase PR #176 and close the stale branch.
- Pin and verify GitHub Actions, Docker images, and Node versions.
- Add a software bill of materials and a dependency-update policy.
- Add a scheduled audit job that reports without silently failing the release gate.
- Standardize the Vercel Node runtime with CI or document the difference.

Acceptance:

- `npm audit --audit-level=high` has zero high or critical findings.
- Every remaining moderate finding has an owner, an upstream reference, and a review date.
- CI is green on `main` for two consecutive commits.
- No action uses a floating tag.
- SBOM is generated and attached to the release.

Dependencies: Workstream 0.

Funding milestone: M1.

## Workstream 2 — Bittrees publication and catalog

Owner: Astra session 2.

Scope:

- Validate `bittrees.project.json` against `schemas/project-manifest.schema.json`.
- Open a pull request to `Bittrees-Technology/mcp` adding the exact source to `data/catalog-sources.json`.
- Add TreeSwap to the reviewed project registry if the catalog owner requires it.
- Add TreeSwap to CryptoDirectory if the product qualifies.
- Fix metadata, canonical URLs, sitemap, robots, and JSON-LD.
- Add a real health and readiness route.
- Document the release and rollback procedure for the Vercel project.

Acceptance:

- MCP catalog lists TreeSwap with the exact repository, branch, commit, and manifest.
- `search_bittrees_tools` returns the TreeSwap project context.
- `get_bittrees_project` returns TreeSwap.
- CryptoDirectory submission is either accepted or explicitly rejected with a reason.
- Canonical URL, Open Graph URL, and JSON-LD `codeRepository` all match the published repository.

Dependencies: Workstream 0.

Funding milestone: M2.

## Workstream 3 — Autonomous both-direction swap validation agent

Owner: Astra session 3.

Scope:

- Build a headless agent that performs BIT → Lightning and Lightning → BIT swaps repeatedly against the closed environment.
- Use the existing regtest lab, adapters, coordinator, and escrow tests rather than inventing a parallel stack.
- Drive the actual UI flow with a browser agent for at least one pass per release.
- Exercise quote selection, invoice binding, expiry, cancellation, restart, ambiguous delivery, reorg, solver withholding, insufficient capacity, and refund.
- Emit a secret-free evidence record per run: run ID, source commit, direction, amounts, fees, quote digest, invoice digest, payment hash, state transitions, final balances, and pass/fail.
- Fail closed on any unreconciled balance or nonterminal settlement.

Acceptance:

- Ten consecutive passes in each direction with zero stuck liabilities.
- Every failure injection produces the documented terminal state and evidence.
- The agent can run on a schedule and open an issue on regression.
- The agent never uses mainnet funds.
- A human can reproduce one run from the recorded commands and evidence.

Dependencies: Workstream 0 for the web build; the closed test environment for live runs.

Funding milestone: M3.

## Workstream 4 — Closed Sepolia evidence chain

Owner: Astra session 4, with human operators and external reviewers.

Scope:

- Phase 1 and Phase 2 of issue #74.
- Two independent authenticated providers and matching BIT observations.
- Separate contract-security and provider-independence reviewers.
- Reviewed BIT manifest.
- Three reviewed Safe wallets with hardware-backed owners.
- Signed preflight, closed deployment, signed postflight, and promotion.
- Exact zero-balance reconciliation.

Acceptance:

- Every artifact in issue #74 Phase 1 and Phase 2 is attached and independently reproducible.
- No role overlap.
- Zero critical, high, or open findings.
- Funding authorization remains false until the release record says otherwise.

Dependencies: Workstream 0; real people and infrastructure.

Funding milestone: M4.

## Workstream 5 — Private service operation and monitoring

Owner: Astra session 5, with operators.

Scope:

- Phase 3 of issue #74.
- Deploy isolated web, relay, coordinator, EVM readers, Lightning adapters, monitors, and alert channels.
- Two independent relays and two independent solvers.
- Two authenticated collectors per safety domain.
- Backups, restore drills, paging, and fail-closed halt behavior.

Acceptance:

- Every service has an exact deployment identity, scoped credential, and retained configuration hash.
- One outage or any collector disagreement closes new exposure while existing claims and refunds remain available.
- Alert delivery is witnessed by the receiving provider.
- Backup restore and disk-full drills pass on the deployed volume.

Dependencies: Workstream 4.

Funding milestone: M5.

## Workstream 6 — Public-testnet campaign

Owner: Astra session 6, with operators.

Scope:

- Phase 4 of issue #74.
- At least seven days, two independent solvers, and twenty selected swaps per solver with ten per direction.
- Every mandatory failure scenario.
- Final closed gate with zero liabilities.
- Aggregate fill, timeout, completion-time, capacity-freshness, and halt history.

Acceptance:

- Campaign evidence is signed and independently verified.
- All required reviews are attached.
- Every finding is closed or explicitly accepted.
- No unresolved incident remains.

Dependencies: Workstream 5.

Funding milestone: M6.

## Workstream 7 — Tiny funded beta

Owner: human release owners.

Scope:

- Phase 5 of issue #74.
- Final five-role signatures.
- Published addresses, source commit, review digests, fees, caps, support, and loss-allocation policy.
- Operator-owned inventory only, materially below tested maxima.

Acceptance:

- The release record authorizes the exact environment and caps.
- The gate opens only after all signatures and live checks.
- Caps rise only through a new signed release supported by observed reliability.

Dependencies: Workstream 6.

Funding milestone: M7.

## Delegation method

Each workstream gets its own Codex session and branch:

```sh
codex exec -m gpt-6.3-astra \
  -C /Users/jhineline/Projects/audit/treeswap \
  -s workspace-write \
  -c approval_policy='"never"' \
  "$(cat docs/audits/2026-12-12/DELEGATION_BRIEF.md)"
```

The session prompt must include the workstream number, the exact files it owns, the acceptance criteria, and the prohibition on funds, secrets, mainnet, and gate opening. Sessions may use the Bittrees MCP for catalog discovery but must not treat discovery as permission.

Recommended parallelization:

- Run Workstream 1 and Workstream 2 in parallel after Workstream 0 merges.
- Run Workstream 3 in parallel with Workstream 4 because it uses the closed local environment.
- Do not start Workstream 5 until Workstream 4 is signed.
- Do not start Workstream 6 until Workstream 5 is stable.
- Do not start Workstream 7 until Workstream 6 is independently reviewed.

## Definition of done for the whole program

- The repository is published under Bittrees Technology and listed in the Bittrees catalog.
- CI is green and the production deployment is bound to the exact commit.
- The autonomous agent proves both directions repeatedly with retained evidence.
- Issue #74 Phases 1–5 are complete with independent evidence.
- The funded beta is authorized by the exact release record, not by this plan.
