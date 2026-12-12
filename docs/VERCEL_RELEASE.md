# TreeSwap web release and rollback

Scope is the unaudited public prototype in Vercel project `bittrees-tech/treeswap`.
The bridge stays simulated. Direct sends are real wallet payments. Never test a
release by sending funds, opening a protocol gate or running a migration.

## Bind the release

1. The release owner records the approved full Git SHA, connected Git repository,
   production branch, reviewed PR, hosted check URLs and approval in the release record.
   Reconcile the organization mirror and personal repository. Match the exact commit
   in both before claiming parity. A catalog manifest revision identifies only the manifest source.
2. Use a clean checkout of that exact commit. Verify the approved SHA independently of
   the branch tip. Require all repository checks on the release SHA and retain the
   two consecutive green main runs required by the completion plan. Stop on any
   mismatch, missing evidence, unexpected skip or audit transport error.
3. Before any operation that could trigger a deploy, confirm the Vercel team,
   linked repository, automatic production assignment, build command
   `npm run vercel-build`, [runtime](SUPPLY_CHAIN.md), environment and approval.
   Capture the previous known-good production deployment ID, immutable URL,
   Git SHA, effective Node version, configuration revision and both alias mappings.
   Verify rollback eligibility and compatibility with current data, credentials
   and external services. Stop if no safe rollback target exists.

Run from the root with `RELEASE_SHA` set to the independently approved 40-character
commit. Use the reviewed Node 22.22.0 environment and Foundry v1.7.1.

```sh
set -eu
test "$(git rev-parse HEAD)" = "${RELEASE_SHA:?approved SHA required}"
test -z "$(git status --porcelain)"
npm ci
npm run lint
npx tsc --noEmit
npm test
forge test
npm run vercel-build
npm audit --omit=dev --audit-level=moderate
npm audit --audit-level=high
npm audit --prefix infra/coordinator/runtime --omit=dev --audit-level=moderate
```

## Generate and attach the SBOM

Use Node 24.20.0 and npm 11.19.0 at the same SHA. Run the Vercel build again.
The [npm SBOM](https://docs.npmjs.com/cli/v10/commands/npm-sbom) step reads both
lockfiles offline, including development and optional dependencies. It normalizes
the checkout name and omits the generated timestamp and UUID. These are pre-build
CycloneDX inventories of npm dependencies. Container OS packages, deployed runtime
and Solidity artifacts require separate evidence.

```sh
set -eu
test "$(node -v)" = v24.20.0
test "$(npm -v)" = 11.19.0
test "$(git rev-parse HEAD)" = "${RELEASE_SHA:?}"
test -z "$(git status --porcelain)"
npm run vercel-build
npm run sbom
first=$(shasum -a 256 outputs/SHA256SUMS)
npm run sbom
test "$first" = "$(shasum -a 256 outputs/SHA256SUMS)"
(cd outputs && shasum -a 256 -c SHA256SUMS)
```

Review the files for private metadata. The authorized publisher verifies the existing
release tag peels to `RELEASE_SHA` locally and on the target repository. Attach only
`treeswap.cdx.json`, `coordinator-runtime.cdx.json` and `SHA256SUMS` from `outputs/`
to that GitHub release. Never upload the entire directory. Record the SHA, lockfile
hashes, tool versions, asset URLs and checksums. Download the assets and verify
against the locally retained checksums. Stop on a duplicate or mismatched asset.

## Promote and verify

With separate production approval, use the linked Vercel project to deploy the
approved Git commit to the production environment or promote its already validated
production build. Avoid duplicate builds. Require Ready state, expected Git source
and full SHA, production configuration and a single deployment ID serving both
`https://treeswap.bittrees.org` and `https://treeswap.vercel.app`. Check the
deployment record and each alias mapping directly. Keep system Git metadata enabled.

Run this read-only check with the expected SHA after promotion and again after rollback.

```sh
set -eu
export RELEASE_SHA
node --input-type=module <<'JS'
import assert from "node:assert/strict";
const sha = process.env.RELEASE_SHA;
assert.match(sha, /^[0-9a-f]{40}$/);
for (const host of ["treeswap.bittrees.org", "treeswap.vercel.app"]) {
  const options = { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) };
  const home = await fetch("https://" + host + "/", options);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.ok(html.includes("https://treeswap.bittrees.org"));
  assert.ok(html.includes("https://github.com/Bittrees-Technology/treeswap"));
  const health = await fetch("https://" + host + "/api/health", options);
  assert.equal(health.status, 200);
  assert.match(health.headers.get("cache-control") ?? "", /no-store/i);
  assert.match(health.headers.get("content-type") ?? "", /^application\/json/i);
  const result = await health.json();
  assert.equal(result.service, "treeswap");
  assert.equal(result.status, "ok");
  assert.equal(result.commit, sha);
  assert.ok(Math.abs(Date.now() - Date.parse(result.checkedAt)) < 60000);
  console.log(host, sha, result.checkedAt);
}
JS
```

Inspect canonical and Open Graph URLs, sitemap and robots for the primary origin,
JSON-LD for the organization repository, security headers, simulation notice and
read-only quote preview. Retain timestamped results and error rates. Health proves
web liveness and commit binding only. A null SHA, redirect, alias split, failed
check, unsafe copy or error spike blocks acceptance.

## Roll back

1. Halt promotion, record the failed deployment ID, symptoms and time, and notify
   the release owner. If traffic moved, the authorized owner selects the saved
   known-good deployment ID in this project and uses [Instant Rollback](https://vercel.com/docs/instant-rollback).
   Confirm its immutable URL and SHA first. If unavailable or incompatible, escalate
   and hold further changes. Never guess a target or rebuild a moving branch.
2. Check both aliases against that deployment ID. Set `RELEASE_SHA` to the recorded
   prior SHA and repeat all verification above. Escalate split aliases or failed checks.
   Routing rollback does not revert databases, secrets or third-party configuration.
3. Retain the incident timeline, operator, both deployment IDs and SHAs, verification
   and remaining risks. Check auto-assignment after rollback. Resume it only with
   explicit release approval for a corrected and fully verified deployment.
