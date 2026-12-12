import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Wallet, id, sha256 } from "ethers";
import { bindSmokeContractIntent } from "../../infra/coordinator/contract-intent-smoke-fixture.mjs";
import { CoordinatorStore, coordinatorCommitmentDigest } from "../../lib/coordinator-store.mjs";
import { lightningActionCommitment } from "../../lib/coordinator-action-runner.mjs";
import { amounts, assertTerminal, checks, reconcile, validateEvidence } from "./evidence.mjs";
import { dispatchAllowed, rejectAdmission, simulateDispatch } from "./faults.mjs";
import { fixtureInvoice, quote } from "./quote.mjs";

function fixtureId(seed) {
  const hex = id(seed).slice(2);
  return [hex.slice(0, 8), hex.slice(8, 12), "4" + hex.slice(13, 16), "8" + hex.slice(17, 20), hex.slice(20, 32)].join("-");
}

function simulatedAccounts(reverse) {
  const principal = BigInt(amounts.bitWei);
  const payer = reverse ? "solver" : "user";
  const recipient = reverse ? "user" : "solver";
  const accounts = { user: 0n, solver: 0n, escrow: 0n, collector: 0n, payerDelta: 0n, receiverDelta: 0n };
  accounts[payer] = principal;
  return { accounts, payer, recipient };
}

export async function runSwap({ sourceCommit, direction, index, scenario, live }) {
  const runId = live ? randomUUID() : fixtureId([sourceCommit, direction, index, scenario].join("/"));
  const hash = label => id(runId + "/" + label);
  const start = live ? Date.now() : (2000000000 + index * 20000) * 1000;
  const clock = () => Math.floor((live ? Date.now() : start) / 1000);
  const wallet = label => live ? Wallet.createRandom() : new Wallet(hash(label));
  const user = wallet("user");
  const solver = wallet("solver");
  const reverse = direction === "lightning-to-bit";
  const directory = await realpath(await mkdtemp(join(live ? live.state : tmpdir(), "validation-")));
  const path = join(directory, "coordinator.sqlite");
  let store = await CoordinatorStore.open(path);
  const reopen = async () => {
    store.close();
    store = await CoordinatorStore.open(path);
    return store;
  };
  let complete = false;
  try {
    const evm = live && await live.deploy({ user, solver, reverse });
    const invoice = live ? await live.invoice(reverse) : fixtureInvoice(hash, clock());
    const now = clock();
    const contract = evm?.contract ?? wallet("contract").address;
    const { settlement, schedule, evidence, rejected } = await quote({
      hash, user, solver, competitor: wallet("competitor"), direction, now, invoice, contract, scenario,
    });
    const transitions = ["quoted"];
    const { accounts, payer, recipient } = simulatedAccounts(reverse);
    const settlementId = hash("settlement");
    const finish = async (finalState, observed, recordedAt = clock()) => {
      const balances = reconcile(direction, finalState, observed);
      if (finalState !== "failed-safe") {
        store.recordTerminal({
          settlementId, terminalState: finalState === "claimed" ? "COMPLETED" : "REFUNDED",
          proofDigest: coordinatorCommitmentDigest({ ...evidence, balances, finalState }),
          assetsReconciled: true, recordedAt,
        });
      }
      await reopen();
      assertTerminal(store, settlementId, finalState);
      const record = validateEvidence({
        schema: "treeswap.validation-run.v1", runId, sourceCommit, environment: "regtest", direction,
        startedAt: new Date(start).toISOString(),
        endedAt: new Date(live ? Date.now() : recordedAt * 1000 + 1000).toISOString(),
        amounts, ...evidence, transitions: [...transitions, finalState], finalState, balances, checks,
        secretsIncluded: false,
      }, scenario);
      complete = true;
      return record;
    };
    if (rejected || await rejectAdmission({ scenario, store, settlement, directory, hash, now })) {
      assert.ok(!live);
      transitions.push(scenario);
      return await finish("failed-safe", accounts);
    }
    store.acceptSettlement(settlement);
    const bound = await bindSmokeContractIntent({
      store, settlement, quoteId: settlement.selectedOfferId, verifyingContract: contract,
      userWallet: user, solverWallet: solver, amount: amounts.bitWei, fee: amounts.feeBitWei,
      settlementContractCodeHash: evm?.codeHash, schedule,
    });
    const intentDigest = bound.contractIntentDigest;
    const receipt = evm ? await evm.open(bound) : { blockNumber: 1, blockHash: hash("block"), hash: hash("tx") };
    store.recordReservation({
      settlementId, reservationId: bound.contractQuoteId, reservationTxHash: receipt.hash,
      reservationBlockNumber: receipt.blockNumber, reservationBlockHash: receipt.blockHash,
      reservationIntentDigest: intentDigest, observedAt: clock(),
    });
    transitions.push("reserved", "escrowed");
    const actionId = hash("action");
    const chain = evm ? await evm.observe(receipt) : { latestBlock: 12, finalizedBlock: 1, canonicalBlockHash: receipt.blockHash };
    const proof = live || scenario === "withheld-preimage" ? null : hash("fixture-proof");
    const authorization = {
      schedule, actionId, chain: { ...chain, escrowBlock: receipt.blockNumber, escrowBlockHash: receipt.blockHash,
        expectedEscrowDigest: intentDigest, escrowDigest: intentDigest },
    };
    const allowed = dispatchAllowed({
      ...authorization, scenario, now: !live && !proof ? schedule.lastSafeClaimAt : clock(),
    });
    if (!live) {
      accounts.escrow = accounts[payer];
      accounts[payer] = 0n;
    }
    if (!allowed) {
      assert.ok(!live);
      transitions.push(scenario);
      // The dry observation advances to the first refundable second, after
      // canonical lock recovery and (for a pause) token service restoration.
      const at = bound.contractRefundAfter;
      assert.ok(at > schedule.lastSafeClaimAt);
      assert.equal(at, schedule.refundAfter);
      assert.equal(dispatchAllowed({ ...authorization, scenario: "happy", now: at }), false);
      accounts[payer] += accounts.escrow;
      accounts.escrow = 0n;
      return await finish("refunded", accounts, at);
    }
    const action = {
      settlementId, actionId, requestId: hash("dispatch"), intentDigest,
      method: reverse ? "/invoicesrpc.Invoices/SettleInvoice" : "/routerrpc.Router/SendPaymentV2",
      paymentHash: settlement.paymentHash, invoiceDigest: settlement.invoiceDigest,
      amountSats: settlement.amountSats, capacityEpoch: 1, plannedAt: clock(),
    };
    if (live) {
      const operation = reverse ? { preimage: invoice.preimage } : invoice.payment;
      store.planAction({ ...action, payloadDigest: lightningActionCommitment(action, operation) });
      const { preimage, payerDelta, receiverDelta } = await live.dispatch({ store, action, invoice, operation, schedule });
      transitions.push("paid");
      const balances = await evm.claim(bound, preimage);
      return await finish("claimed", { ...balances, payerDelta, receiverDelta });
    }
    store.planAction({ ...action, payloadDigest: hash("simulated-operation") });
    await simulateDispatch({ scenario, store, reopen, action, hash, now });
    assert.equal(store.getAction(actionId).dispatchCount, 1);
    if (scenario !== "happy" && scenario !== "reorg-after-claim") transitions.push(scenario);
    transitions.push("paid");
    accounts.payerDelta -= BigInt(action.amountSats);
    accounts.receiverDelta += BigInt(action.amountSats);
    assert.equal(sha256(proof), bound.paymentHash);
    const payout = () => {
      accounts.collector += BigInt(bound.contractFeeBitAmount);
      accounts[recipient] += BigInt(bound.contractBitAmount) - accounts.collector;
      accounts.escrow -= BigInt(bound.contractBitAmount);
    };
    if (scenario === "reorg-after-claim") {
      const locked = { ...accounts };
      payout();
      reconcile(direction, "claimed", accounts);
      transitions.push("claim-included");
      Object.assign(accounts, locked);
      transitions.push(scenario);
      assert.throws(() => reconcile(direction, "claimed", accounts));
      assert.throws(() => store.claimAction(actionId, now), /not dispatchable/);
      transitions.push("reconfirmed");
    }
    payout();
    return await finish("claimed", accounts);
  } finally {
    store.close();
    if (!live || complete) await rm(directory, { recursive: true, force: true });
  }
}
