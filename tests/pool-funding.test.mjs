import assert from "node:assert/strict";
import test from "node:test";
import { buildPlan, validateConfig } from "../scripts/pool-funding.mjs";

const base = {
  schema: "treeswap.pool-funding.v1",
  environment: "live",
  chain: { id: 1, rpcUrlEnv: "MAINNET_RPC_URL" },
  bit: {
    token: "0x57a447e4d5e18a9423408c365963a73f08b9d18c",
    vault: "0x1111111111111111111111111111111111111111",
    gate: "0x2222222222222222222222222222222222222222",
    solver: "0x3333333333333333333333333333333333333333",
    amountWei: "100000000000000000000",
  },
  lightning: {
    network: "mainnet",
    peerPubkey: "02" + "a".repeat(64),
    peerHost: "127.0.0.1:9735",
    localAmountSats: 1_000_000,
    pushAmountSats: 500_000,
    private: true,
    feeRateSatPerVbyte: 2,
  },
  caps: {
    maxSwapBitWei: "10000000000000000000",
    maxEpochBitWei: "50000000000000000000",
    dailySats: 100_000,
  },
};

test("pool funding config validates and produces unsigned steps", () => {
  const plan = buildPlan(base);
  assert.equal(plan.schema, "treeswap.pool-funding-plan.v1");
  assert.equal(plan.fundingAuthorization, false);
  assert.equal(plan.requiresHumanSignature, true);
  assert.equal(plan.steps.length, 4);
  assert.equal(plan.steps[0].id, "approve-bit");
  assert.match(plan.steps[0].data, /^0x095ea7b3/);
  assert.equal(plan.steps[1].id, "deposit-bit");
  assert.match(plan.steps[1].data, /^0xb6b55f25/);
  assert.match(plan.steps[2].command, /^lncli --network=mainnet connect 02/);
  assert.match(plan.steps[3].command, /openchannel --private --sat_per_vbyte=2/);
  assert.ok(!JSON.stringify(plan).includes("privateKey"));
  assert.ok(!JSON.stringify(plan).includes("mnemonic"));
});

test("pool funding config rejects extra or unsafe fields", () => {
  assert.throws(() => validateConfig({ ...base, extra: true }), /exactly/);
  assert.throws(() => validateConfig({ ...base, bit: { ...base.bit, token: "0x1234" } }), /address/);
  assert.throws(
    () => validateConfig({ ...base, caps: { ...base.caps, maxSwapBitWei: "1000000000000000000000" } }),
    /cannot exceed/,
  );
  assert.throws(
    () => validateConfig({ ...base, lightning: { ...base.lightning, pushAmountSats: 2_000_000 } }),
    /pushAmountSats/,
  );
  assert.throws(
    () => validateConfig({ ...base, lightning: { ...base.lightning, peerPubkey: "03" + "a".repeat(63) } }),
    /peerPubkey/,
  );
});

test("pool funding config refuses a daily cap above spendable channel liquidity", () => {
  assert.throws(
    () => validateConfig({ ...base, caps: { ...base.caps, dailySats: 600_000 } }),
    /dailySats/,
  );
});
