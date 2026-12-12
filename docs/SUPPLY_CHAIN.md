# TreeSwap supply chain

## Audit register, 2026-12-12

The [web audit](https://github.com/bobofbuilding/treeswap/actions/runs/48927712820/job/150482154754) at
`928784c8ca49d3694b92a2ea736f6b4013216029` reported zero production findings and
eight moderate development entries. The [runtime audit](https://github.com/bobofbuilding/treeswap/actions/runs/48927712820/job/150482154757)
also reported zero production findings. That coordinator job later failed during deployment rehearsal.
Run fresh audits for every candidate. A registry error leaves the gate unverified.

The eight entries are two vulnerable leaves and six dependents. All eight lock entries
have `dev: true`. Build tools can still process untrusted input. Avoid untrusted archives
in image generation and keep development servers off public interfaces.
The owner is the proposed TreeSwap review role. The date is the next review deadline.

| Locked package | Owner | Upstream advisory | Safe update assessment | Review by |
| --- | --- | --- | --- | --- |
| vinext 1.4.8 | Web build maintainer | [fflate][zip] | No verified parent upgrade. Reject npm's breaking downgrade to 0.2.1. | 2026-12-19 |
| @vercel/og 1.0.3 | Web build maintainer | [fflate][zip] | No verified compatible release. Pins Satori 0.33.5. | 2026-12-19 |
| satori 0.33.5 | Web build maintainer | [fflate][zip] | Pins fflate 0.7.3. Require a parent-supported update past the affected chain through 0.64.0. | 2026-12-19 |
| fflate 0.7.3 | Web build maintainer | [ZIP64 hang][zip] | 0.7.5 fixes this line. Outside Satori's exact pin, so test before adoption. | 2026-12-19 |
| drizzle-kit 0.31.10 | Database tooling maintainer | [esbuild][serve] | No verified drop-in upgrade. Reject npm's breaking downgrade to 0.18.1. | 2026-12-19 |
| @esbuild-kit/esm-loader 2.6.5 | Database tooling maintainer | [esbuild][serve] | No verified fixed loader. Track Drizzle's removal or update of core-utils. | 2026-12-19 |
| @esbuild-kit/core-utils 3.3.2 | Database tooling maintainer | [esbuild][serve] | No compatible fix within its esbuild range ~0.18.20. | 2026-12-19 |
| esbuild 0.18.20 under core-utils | Database tooling maintainer | [Dev server][serve] | 0.25.0 fixes it. Root 0.28.2 and Drizzle's separate 0.25.12 leave the nested copy unchanged. | 2026-12-19 |

[zip]: https://github.com/advisories/GHSA-px8p-9vwx-vf98
[serve]: https://github.com/advisories/GHSA-67mh-4wv8-2f99

### Earlier audit entries to recheck

| Locked package | Owner | Upstream advisory | Update in lockfile | Review by |
| --- | --- | --- | --- | --- |
| satori 0.33.5 | Web build maintainer | [SVG escaping](https://github.com/advisories/GHSA-wx4j-mvgx-mqwp) | Fixed at 0.33.5. The separate ZIP issue remains above. | 2026-12-19 |
| terser 5.51.4 | Web build maintainer | [Source maps](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) | Already past 5.51.3. | 2026-12-19 |
| typescript-eslint and @typescript-eslint/typescript-estree 8.75.0 | Lint maintainer | [minimatch](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Nested minimatch 11.0.12 is past 11.0.8. | 2026-12-19 |

Recheck weekly and before release. Escalate new production findings and high or critical
development findings immediately. Review upstream changes and lockfile provenance in a
focused PR. Test image generation or migration output as applicable, then run all
[release checks](VERCEL_RELEASE.md). Keep both production gates at moderate and
the full gate at high. Never use a forced downgrade or ignore list to clear a gate.
Keep the separate Node and CA trust review from [#176](https://github.com/bobofbuilding/treeswap/pull/176)
open until the selected runtime, CA store, running digests and client behavior are verified.

## Reviewed inputs

| Input | Pin |
| --- | --- |
| actions/checkout | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| actions/setup-node | `820762786026740c76f36085b0efc47a31fe5020` |
| foundry-rs/foundry-toolchain | `908c540300062bd5a7e473851cdb4282204cee09`, Foundry `v1.7.1` |
| Main CI and .nvmrc | Node `22.22.0` |
| Shared session check | Node `24.20.0` |
| Release SBOM | Node `24.20.0`, npm `11.19.0` |
| Four service bases and regtest Node helpers | `node:22.22.0-alpine@sha256:e4bf2a82ad0a4037d28035ae71529873c069b13eb0455466ae0bc13363826e34` |
| Regtest Bitcoin | `bitcoin/bitcoin:31.1@sha256:da25cedc66b1daefff9f412ee196c901a899c3fa68a33b20849c3e08b5c40d63` |
| Regtest Lightning | `lightninglabs/lnd:v0.21.2-beta@sha256:17e7e5adf823717a8e1ba7e02ac5d90eb58a029b5d30073914f64ab23e7cebf4` |

Compose builds local service images from the checkout without registry tags.
The coordinator smoke script runs the image ID returned by its build. CI labels
build outputs with the Git SHA. Record actual image digests separately before deployment.

Vercel was configured for Node 24.x at audit time. [Vercel manages minor and patch releases](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).
The root `engines.node` range `>=22.16.0` is a compatibility floor and can select a
newer major on Vercel. Verify the effective build and function major before release.
Hold if it differs from 24.x until reviewed. Run the Vercel build on the 24.x
release toolchain as well as CI 22.22.0. A shared-session test alone covers only that contract.
