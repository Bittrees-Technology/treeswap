# TreeSwap publication follow-up, 2026-12-12

## Proposed comment for [TreeSwap #176](https://github.com/bobofbuilding/treeswap/pull/176)

Superseded for dependency remediation by main at
[c8d5e2d](https://github.com/bobofbuilding/treeswap/commit/c8d5e2d383a633f8e815c5d90ebece4691b6a48d).
Please do not merge this conflicting draft. It targets Next and eslint-config-next
16.3.8, while main already has 16.5.1 and updated React/RSC, Vinext and Wrangler
dependencies. Reconcile any remaining fixes against the current lockfiles and
retain both production and full audit gates.

F08 remains open. Review the Node image and CA distrust changes separately against
current upstream releases. Verify running image digests, effective runtimes and
real-client certificate acceptance and rejection before closing that finding.

## [MCP #51](https://github.com/Bittrees-Technology/mcp/pull/51)

At head `0ae543d9acd4be81c9f44b90dbcfb4fb84459902`, the PR is open and mergeable
with no requested reviewer or submitted review. The proposed source tracks
`Bittrees-Technology/treeswap`, branch `main`, path `bittrees.project.json`.
Its manifest revision is `510b002754688310e0a57d8111c4a07b8366a27c`.
The local manifest validates against the [PR schema](https://github.com/Bittrees-Technology/mcp/blob/0ae543d9acd4be81c9f44b90dbcfb4fb84459902/schemas/project-manifest.schema.json).

The [service checks](https://github.com/Bittrees-Technology/mcp/actions/runs/48928322930)
and Vercel preview passed. The [updated exclusion test](https://github.com/Bittrees-Technology/mcp/blob/0ae543d9acd4be81c9f44b90dbcfb4fb84459902/test/catalog.test.mjs#L223)
now checks that the pending preview cannot be selected. Have a catalog reviewer
confirm the exclusion change, identity, origin, affiliation, aliases, owner and
public `project.context` capability. Reconcile the current source revision before
approval. Selection requires a reviewer decision to change `approval` from
`pending` to `approved`. No private reads, actions or scopes.

## Draft CryptoDirectory issue

**Title** — Review TreeSwap for a Payments listing as a public prototype

**Target** — [CryptoDirectory intake](https://github.com/Bittrees-Technology/crypto-directory/blob/main/content/submissions/README.md)

Please determine whether public prototypes qualify. TreeSwap has a public interface
and a public protocol repository. A search of the directory repository found no
TreeSwap match. Check the current feed and pending submissions for the name and
both web aliases before creating one entry. Use `pending_audit` if accepted for intake.

| Field | Proposed value |
| --- | --- |
| name | TreeSwap |
| lead_category | Payments |
| tags | Payments, Cross-chain |
| ecosystem | Bitcoin, Ethereum |
| description | TreeSwap is an unaudited prototype that simulates swaps between Bitcoin Lightning and Bittrees BIT. Separate direct sends are real wallet payments requiring confirmation. |
| primary_url | https://treeswap.bittrees.org |
| product_url | n/a |
| founded | Confirm with the project owner. Repository history begins in 2026. |
| hq | Confirm country or eligibility for the directory's Metaverse designation. |
| token | n/a for a TreeSwap-issued token. BIT is an asset used by the prototype. |
| twitter | n/a |

Use the [public README](https://github.com/Bittrees-Technology/treeswap#readme)
and [protocol](https://github.com/Bittrees-Technology/treeswap/blob/main/docs/PROTOCOL.md)
to check scope. Confirm the founding year and HQ before converting this issue
to the [intake template](https://github.com/Bittrees-Technology/crypto-directory/blob/main/content/submissions/submission-template.json).
Hold if the directory requires live settlement. Record the decision and reason.
No submission, approval, security endorsement or publication is implied.
