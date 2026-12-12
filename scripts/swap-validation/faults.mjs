import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";
import { ContractIntentWalletAbuseStore } from "../../lib/contract-intent-wallet-abuse-store.mjs";
import { acquireContractIntentWalletEdgeReplicaFence as acquire } from "../../lib/contract-intent-wallet-edge-perimeter.mjs";
import {
  authorizeLightningAction, issueLightningAuthorization, validateLightningDispatch,
  TREE_SWAP_SETTLEMENT_POLICY_V1 as policy,
} from "../../lib/settlement-policy.mjs";
import { evaluateSafetyMonitor } from "../../lib/safety-monitor.mjs";
import { amounts } from "./evidence.mjs";

async function diskFull(hash, now) {
  const ledger = await ContractIntentWalletAbuseStore.open({ path: ":memory:", initialize: true, allowMemory: true });
  // Synchronous, isolated injection at the SQLite write boundary. Never fill a host volume.
  const exec = DatabaseSync.prototype.exec;
  const hook = mock.method(DatabaseSync.prototype, "exec", function (sql) {
    if (sql === "BEGIN IMMEDIATE") throw new Error("SQLITE_FULL");
    return exec.call(this, sql);
  });
  try {
    assert.throws(() => ledger.consume({
      now, sessionDigest: hash("session"), sessionExpiresAt: now + 600,
    }), error => error.cause?.message === "SQLITE_FULL");
    assert.equal(ledger.status().haltedOnStorageFailure, true);
  } finally {
    hook.mock.restore();
    ledger.close();
  }
}

export async function rejectAdmission({ scenario, store, settlement, directory, hash, now }) {
  switch (scenario) {
    case "disk-full":
      await diskFull(hash, now);
      return true;
    case "crash-fence": {
      const owner = new AbortController();
      const fence = await acquire({ runtimeDirectory: directory, signal: owner.signal });
      try {
        await assert.rejects(acquire({ runtimeDirectory: directory, signal: new AbortController().signal }),
          /unreconciled crash holds the fence/);
      } finally {
        owner.abort();
        await fence.release();
      }
      return true;
    }
    case "duplicate-payment-hash":
    case "duplicate-nonce": {
      const prior = {
        ...settlement, settlementId: hash("prior"), intentDigest: hash("prior-intent"),
        selectedOfferId: hash("prior-offer"), pricingId: hash("prior-pricing"),
        ...(scenario === "duplicate-nonce" ? { paymentHash: hash("prior-payment") } : { intentNonce: "2" }),
      };
      store.acceptSettlement(prior);
      store.recordTerminal({ settlementId: prior.settlementId, terminalState: "REFUNDED",
        proofDigest: hash("prior-refund"), assetsReconciled: true, recordedAt: now });
      assert.throws(() => store.acceptSettlement(settlement), /existing nonce, intent, or payment hash/);
      return true;
    }
    default: {
      const required = settlement.direction === "bit-to-lightning" ? BigInt(amounts.lightningSats) : BigInt(amounts.bitWei);
      const available = scenario === "insufficient-capacity" ? required - 1n : required;
      const credited = BigInt(amounts.bitWei) - (scenario === "fee-on-transfer" ? 1n : 0n);
      return available < required || credited !== BigInt(amounts.bitWei);
    }
  }
}

export function dispatchAllowed({ scenario, schedule, now, chain, actionId }) {
  const service = { riskGateEnabled: true, balancesReconciled: true, lightningNodeSynced: true, adapterHealthy: true };
  const input = { chain: { ...chain }, service, schedule, nowSeconds: now, policy, actionId };
  if (scenario === "reorg-before-authorization") input.chain.canonicalBlockHash = null;
  if (scenario === "provider-disagreement") input.chain.escrowDigest = null;
  if (scenario === "monitor-halt") {
    const monitor = evaluateSafetyMonitor({
      now, observations: [], maximumObservationAgeSeconds: 30, expectedSafetyPolicyDigest: actionId,
    });
    assert.ok(monitor.reasonCodes.some(code => code.endsWith("_COLLECTOR_OUTAGE")));
    service.riskGateEnabled = monitor.healthy;
  }
  if (scenario === "token-pause") service.balancesReconciled = false;
  if (scenario === "refund-boundary") input.nowSeconds = schedule.refundAfter;
  if (!authorizeLightningAction(input).authorized) return false;
  const authorization = issueLightningAuthorization(input);
  if (scenario === "reorg-after-authorization") input.chain.canonicalBlockHash = null;
  return validateLightningDispatch({ ...input, authorization }).authorized;
}

export async function simulateDispatch({ scenario, reopen, store, action, hash, now }) {
  const { actionId, method } = action;
  if (scenario === "restart-before-dispatch") store = await reopen();
  assert.equal(store.getAction(actionId).state, "PENDING");
  store.claimAction(actionId, now);
  const observedState = method.endsWith("SendPaymentV2") ? "SUCCEEDED" : "SETTLED";
  if (scenario === "restart-after-dispatch") {
    store = await reopen();
    store.recoverInterruptedActions(now);
  } else {
    const ambiguous = scenario === "ambiguous-response";
    store.recordActionResult({
      actionId, outcome: ambiguous ? "ambiguous" : "confirmed", resultCode: ambiguous ? "TIMEOUT" : observedState,
      resultDigest: hash("result"), recordedAt: now,
    });
  }
  if (scenario === "restart-after-dispatch" || scenario === "ambiguous-response") {
    assert.equal(store.getAction(actionId).state, "UNKNOWN");
    assert.throws(() => store.claimAction(actionId, now));
    store.reconcileAction({ actionId, observedAt: now, observedState, observationDigest: hash("lookup") });
  }
  assert.equal(store.getAction(actionId).state, "CONFIRMED");
}
