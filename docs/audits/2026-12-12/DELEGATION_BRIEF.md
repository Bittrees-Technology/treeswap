# Codex delegation brief — TreeSwap completion

You are the assigned engineering agent for TreeSwap. Work in `/Users/jhineline/Projects/audit/treeswap`. Read `docs/audits/2026-12-12/AUDIT.md`, `COMPLETION_PLAN.md`, and `FUNDING_AND_VALIDATION.md` before changing code.

## Identity and model

- Runtime: local Codex harness (`codex exec`).
- Assigned model: `gpt-6.3-astra`.
- The original request said "aster 5.3". No 5.3 Astra model exists in the current catalog. Record this substitution in your first status message.

## Current state

- Audited commit: `ec9caf18c615638836c44f6b47fd0547c83ff524`.
- Working branch with the security fixes: `audit/2026-12-12`.
- The branch already upgrades Next, React, RSC, Vinext, Vite plugin, Wrangler, and the `ws` override.
- On that branch: lint passes, TypeScript passes, 924 application tests pass with 1 skip, 69 Solidity tests pass, both production builds pass, production audit is clean, and the full audit has no high or critical findings.
- The live Vercel deployment is still on the older, vulnerable dependency set until the branch is merged and redeployed.
- Open issue #74 contains the external evidence gates.
- PR #176 is stale and conflicting.

## Non-negotiable guardrails

1. Do not move funds, open the protocol gate, deploy mainnet contracts, or publish a funding authorization.
2. Do not commit secrets, RPC URLs, macaroons, private keys, invoices, or preimages.
3. Do not weaken `npm audit`, remove tests, skip checks, or suppress advisories to make CI green.
4. Do not push directly to `main` unless the task explicitly says the publication commit is authorized.
5. Do not use the browser to bypass a denied API. Use the Bittrees MCP for discovery only; discovery is not permission.
6. Do not describe the bridge as live. It is a simulation; direct sends are real wallet payments.
7. Keep changes consistent with the existing style: small modules, exact-data validation, fail-closed behavior, and tests.

## Required verification before you report

```sh
npm run lint
npx tsc --noEmit
npm test
forge test
npm run vercel-build
npm audit --omit=dev --audit-level=moderate
npm audit --audit-level=high
```

Report the exact commands, pass/fail counts, and any remaining advisory with its owner and review date.

## Publication context

- Personal repository: `bobofbuilding/treeswap`.
- Target organization repository: `Bittrees-Technology/treeswap` (does not exist yet).
- Vercel project: `bittrees-tech/treeswap`, production aliases `https://treeswap.bittrees.org` and `https://treeswap.vercel.app`.
- Bittrees project manifest schema: `agent.bittrees.project.v1` in `Bittrees-Technology/mcp/schemas/project-manifest.schema.json`.
- Catalog source registration: `Bittrees-Technology/mcp/data/catalog-sources.json`.
- CryptoDirectory: `https://cd.bittrees.org/data/projects.json`.

## First assignment

Execute Workstream 1 and Workstream 2 from `COMPLETION_PLAN.md`:

1. Confirm the audited branch still passes every required check.
2. Close or supersede PR #176 with a clear comment.
3. Resolve or document the remaining moderate development-only advisories.
4. Add a real `/api/health` route or remove the dead citation.
5. Fix canonical, Open Graph, sitemap, and JSON-LD URLs to `https://treeswap.bittrees.org`.
6. Validate `bittrees.project.json` against the schema.
7. Open a pull request to `Bittrees-Technology/mcp` adding the TreeSwap source entry, or prepare the exact patch and issue if you lack permission.
8. Open a CryptoDirectory submission or issue if the product qualifies.
9. Do not merge, deploy, or push to `main` until the human owner approves the exact commit and deployment.
10. Return a short status with branch names, commit SHAs, PR links, test counts, and blockers.

## Output format

Return:

- What you changed, with file paths.
- What you verified, with exact results.
- What is blocked and why.
- The exact next action the human owner must take.
- Any decision you made without explicit guidance.
