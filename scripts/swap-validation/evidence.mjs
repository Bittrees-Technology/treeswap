import assert from "node:assert/strict";

export const directions = ["bit-to-lightning", "lightning-to-bit"];
export const amounts = Object.freeze({
  bitWei: "100000000000000000000", lightningSats: "10000", feeBitWei: "1000000000000000000",
});

export const outcomes = Object.freeze({
  happy: "claimed",
  "quote-expired": "failed-safe",
  "invoice-amount": "failed-safe",
  "invoice-payee": "failed-safe",
  "cancel-quote": "failed-safe",
  "cancel-invoice": "failed-safe",
  "restart-before-dispatch": "claimed",
  "restart-after-dispatch": "claimed",
  "ambiguous-response": "claimed",
  "withheld-preimage": "refunded",
  "insufficient-capacity": "failed-safe",
  "reorg-before-authorization": "refunded",
  "reorg-after-authorization": "refunded",
  "reorg-after-claim": "claimed",
  "token-pause": "refunded",
  "fee-on-transfer": "failed-safe",
  "duplicate-payment-hash": "failed-safe",
  "duplicate-nonce": "failed-safe",
  "refund-boundary": "refunded",
  "provider-disagreement": "refunded",
  "monitor-halt": "refunded",
  "disk-full": "failed-safe",
  "crash-fence": "failed-safe",
});

export function assertTerminal(store, settlementId, finalState) {
  assert.equal(store.listNonterminalSettlements().length, 0);
  if (finalState === "failed-safe") {
    assert.equal(store.getSettlement(settlementId), null);
    return;
  }
  assert.ok(["claimed", "refunded"].includes(finalState));
  const row = store.getSettlement(settlementId);
  assert.equal(row.terminalState, finalState === "claimed" ? "COMPLETED" : "REFUNDED");
  assert.ok(!row.reconciliationRequired && !row.haltCode);
  const actions = store.listSettlementActions(settlementId);
  assert.deepEqual(actions.map(action => action.state), finalState === "claimed" ? ["CONFIRMED"] : []);
}

// Both roles start with exactly the principal on the sending side. Check each
// account separately, including the fee collector and both channel endpoints.
export function reconcile(direction, finalState, observed) {
  assert.ok(directions.includes(direction));
  assert.ok(["claimed", "refunded", "failed-safe"].includes(finalState));
  const claimed = finalState === "claimed";
  const userPays = direction === directions[0];
  const principal = BigInt(amounts.bitWei);
  const fee = claimed ? BigInt(amounts.feeBitWei) : 0n;
  const sats = claimed ? BigInt(amounts.lightningSats) : 0n;
  assert.deepEqual(observed, {
    user: userPays === claimed ? 0n : principal - fee,
    solver: userPays === claimed ? principal - fee : 0n,
    escrow: 0n, collector: fee, payerDelta: -sats, receiverDelta: sats,
  });
  return {
    userBitWei: String(observed.user), escrowBitWei: String(observed.escrow),
    solverBitWei: String(observed.solver), lightningSats: String(observed.receiverDelta),
  };
}

export const checks = Object.freeze([
  { name: "no-nonterminal-settlement", pass: true },
  { name: "exact-balance-reconciliation", pass: true },
]);

export function validateEvidence(record, scenario) {
  assert.ok(Object.hasOwn(outcomes, scenario));
  assert.deepEqual(Object.keys(record).sort(), [
    "schema", "runId", "sourceCommit", "environment", "direction", "startedAt", "endedAt",
    "amounts", "quoteDigest", "invoiceDigest", "paymentHash", "transitions", "finalState",
    "balances", "checks", "secretsIncluded",
  ].sort());
  assert.equal(record.schema, "treeswap.validation-run.v1");
  assert.match(record.runId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(record.sourceCommit, /^[0-9a-f]{40}$/);
  assert.equal(record.environment, "regtest");
  assert.equal(new Date(record.startedAt).toISOString(), record.startedAt);
  assert.equal(new Date(record.endedAt).toISOString(), record.endedAt);
  assert.ok(record.endedAt >= record.startedAt);
  assert.deepEqual(record.amounts, amounts);
  for (const hash of [record.quoteDigest, record.invoiceDigest, record.paymentHash]) {
    assert.match(hash, /^0x(?!0{64}$)[0-9a-f]{64}$/);
  }
  const state = outcomes[scenario];
  assert.equal(record.finalState, state);
  const path = ["quoted"];
  if (state !== "failed-safe") path.push("reserved", "escrowed");
  if (scenario !== "happy" && scenario !== "reorg-after-claim") path.push(scenario);
  if (state === "claimed") path.push("paid");
  if (scenario === "reorg-after-claim") path.push("claim-included", scenario, "reconfirmed");
  path.push(state);
  assert.deepEqual(record.transitions, path);
  const { userBitWei, solverBitWei, escrowBitWei, lightningSats } = record.balances;
  for (const value of [userBitWei, solverBitWei, escrowBitWei, lightningSats]) assert.match(value, /^(0|[1-9]\d{0,30})$/);
  assert.deepEqual(record.balances, reconcile(record.direction, state, {
    user: BigInt(userBitWei), solver: BigInt(solverBitWei), escrow: BigInt(escrowBitWei),
    collector: state === "claimed" ? BigInt(amounts.feeBitWei) : 0n,
    payerDelta: -BigInt(lightningSats), receiverDelta: BigInt(lightningSats),
  }));
  assert.deepEqual(record.checks, checks);
  assert.equal(record.secretsIncluded, false);
  return record;
}
