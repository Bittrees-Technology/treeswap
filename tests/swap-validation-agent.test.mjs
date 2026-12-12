import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { assertTerminal, directions, outcomes, reconcile, validateEvidence } from "../scripts/swap-validation/evidence.mjs";
import { runSwap } from "../scripts/swap-validation/run.mjs";

const sourceCommit = "a".repeat(40);
const run = (direction, scenario = "happy", index = 1) => runSwap({ sourceCommit, direction, scenario, index });

test("both directions use distinct deterministic signed fixtures and exact v1 evidence", async () => {
  const first = await run(directions[0]);
  assert.deepEqual(await run(directions[0]), first);
  const reverse = await run(directions[1]);
  assert.notEqual(first.paymentHash, reverse.paymentHash);
  assert.notEqual(first.paymentHash, (await run(directions[0], "happy", 2)).paymentHash);
  assert.equal(first.balances.solverBitWei, "99000000000000000000");
  assert.equal(reverse.balances.userBitWei, "99000000000000000000");
  assert.deepEqual(first.transitions, ["quoted", "reserved", "escrowed", "paid", "claimed"]);
  for (const patch of [
    { environment: "mainnet" }, { sourceCommit: "HEAD" }, { secretsIncluded: true }, { invoice: "secret" },
    { startedAt: "yesterday" }, { amounts: { ...first.amounts, feeBitWei: 1 } }, { checks: [] },
    { paymentHash: "0x" }, { transitions: ["paid", "claimed"] }, { finalState: "pending" },
    { balances: { ...first.balances, preimage: "secret" } }, { balances: { ...first.balances, userBitWei: "1" } },
  ]) assert.throws(() => validateEvidence({ ...first, ...patch }, "happy"));
});

test("nonterminal and unresolved rows cannot be reported as completed", () => {
  const store = {
    listNonterminalSettlements: () => [], getSettlement: () => ({ terminalState: "COMPLETED" }),
    listSettlementActions: () => [{ state: "CONFIRMED" }],
  };
  assertTerminal(store, "id", "claimed");
  assert.throws(() => assertTerminal({ ...store, listNonterminalSettlements: () => [{}] }, "id", "claimed"));
  assert.throws(() => assertTerminal({ ...store, listSettlementActions: () => [{ state: "UNKNOWN" }] }, "id", "claimed"));
  assert.throws(() => assertTerminal(store, "id", "failed-safe"));
  assert.throws(() => assertTerminal(store, "id", "refunded"));
});

test("one wei or one sat of drift on any account fails reconciliation", () => {
  const balances = { user: 0n, solver: 99n * 10n ** 18n, collector: 10n ** 18n,
    escrow: 0n, payerDelta: -10000n, receiverDelta: 10000n };
  reconcile(directions[0], "claimed", balances);
  for (const key of Object.keys(balances)) {
    assert.throws(() => reconcile(directions[0], "claimed", { ...balances, [key]: balances[key] + 1n }));
  }
  assert.throws(() => reconcile(directions[1], "claimed", balances));
  assert.throws(() => reconcile(directions[0], "refunded", balances));
});

test("every injected fault reaches the expected state in both directions", async () => {
  const matrix = {
    claimed: ["restart-before-dispatch", "restart-after-dispatch", "ambiguous-response", "reorg-after-claim"],
    refunded: ["withheld-preimage", "refund-boundary", "reorg-before-authorization", "reorg-after-authorization",
      "token-pause", "provider-disagreement", "monitor-halt"],
    "failed-safe": ["quote-expired", "invoice-amount", "invoice-payee", "cancel-quote", "cancel-invoice",
      "insufficient-capacity", "fee-on-transfer", "duplicate-payment-hash", "duplicate-nonce", "disk-full", "crash-fence"],
  };
  assert.deepEqual(Object.keys(outcomes).sort(), ["happy", ...Object.values(matrix).flat()].sort());
  for (const [expected, scenarios] of Object.entries(matrix)) {
    for (const scenario of scenarios) {
      for (const direction of directions) {
        const record = await run(direction, scenario);
        assert.equal(record.finalState, expected);
        assert.ok(record.transitions.includes(scenario));
        assert.equal(record.balances.escrowBitWei, "0");
        assert.equal(record.balances.lightningSats, expected === "claimed" ? "10000" : "0");
      }
    }
  }
});

test("CLI rejects unsafe targets, requires opt-in, records replay and never overwrites", async t => {
  const dir = await mkdtemp(join(tmpdir(), "validation-cli-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cli = (...args) => spawnSync(process.execPath, ["scripts/run-swap-validation-agent.mjs",
    "--evidence-dir", dir, ...args], { encoding: "utf8", env: { ...process.env, TREESWAP_ALLOW_REGTEST: "" } });
  for (const args of [[], ["--dry-run", "--environment", "mainnet"], ["--dry-run", "--runs", "0"],
    ["--dry-run", "--direction", "both", "--direction", "both"], ["--dry-run", "--fault", "secret-marker"]]) {
    const result = cli(...args);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /secret-marker/);
  }
  assert.deepEqual(await readdir(dir), []);
  const args = ["--dry-run", "--direction", directions[0], "--index", "3"];
  assert.equal(cli(...args).status, 0);
  const manifest = JSON.parse(await readFile(join(dir, "campaign.json")));
  assert.equal(manifest.status, "passed");
  assert.match(manifest.completed[0].command, /--dry-run .*--index 3 /);
  const raw = await readFile(join(dir, manifest.completed[0].file), "utf8");
  assert.doesNotMatch(raw, /lnbcrt|preimage|macaroon|privateKey|paymentSecret|https?:/i);
  validateEvidence(JSON.parse(raw), "happy");
  assert.equal(cli(...args).status, 1);
});
