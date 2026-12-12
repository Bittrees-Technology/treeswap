import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createPrivateKey, createPublicKey, randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, realpath, rmdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { sha256 } from "ethers";
import { dispatchLightningAction } from "../../lib/coordinator-action-runner.mjs";
import { signLightningAuthorizationEnvelope } from "../../lib/lightning-authorization-envelope.mjs";
import { verifyLightningAdapterResponseEnvelope } from "../../lib/lightning-adapter-response.mjs";
import { invoiceDigest } from "../../lib/lnd-rest-client.mjs";
import { TREE_SWAP_SETTLEMENT_POLICY_V1 as policy, validateHeldHtlc } from "../../lib/settlement-policy.mjs";
import { amounts } from "./evidence.mjs";
import { withAnvil } from "./escrow.mjs";

const lab = "infra/regtest";
const random = () => "0x" + randomBytes(32).toString("hex");
const now = () => Math.floor(Date.now() / 1000);
const amountSats = amounts.lightningSats;
const keyId = "regtest-coordinator-1";

// Do not inherit wallet, RPC, fork, compose project or adapter overrides.
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
function compose(args, input = "") {
  return new Promise((resolve, reject) => {
    const child = execFile("docker", [
      "compose", "--env-file", lab + "/.state/runtime.env", "-f", lab + "/compose.yml",
      "--profile", "adapter", "exec", "-T", ...args,
    ], { env, timeout: 60000, maxBuffer: 262144 }, (error, stdout) => {
      if (error) reject(new Error("regtest transport failed"));
      else resolve(stdout);
    });
    child.stdin.on("error", reject);
    child.stdin.end(input);
  });
}

async function lnd(node, ...args) {
  return JSON.parse(await compose([node, "lncli", "--network=regtest", ...args]));
}

async function info(node) {
  const result = await lnd(node, "getinfo");
  assert.deepEqual(result.chains.map(chain => chain.network), ["regtest"]);
  assert.equal(result.synced_to_chain, true);
  return result;
}

async function balances() {
  const [a, b] = await Promise.all(["alice", "bob"].map(async node => {
    const { channels } = await lnd(node, "listchannels");
    assert.equal(channels.length, 1);
    assert.ok(channels[0].active);
    assert.ok(Array.isArray(channels[0].pending_htlcs));
    return channels[0];
  }));
  assert.equal(a.channel_point, b.channel_point);
  return { payer: BigInt(a.local_balance), receiver: BigInt(b.local_balance),
    pending: a.pending_htlcs.length + b.pending_htlcs.length };
}

async function lightning(state) {
  const privateKey = createPrivateKey(await readFile(state + "/coordinator-private.pem"));
  const keys = {};
  for (const [role, node] of [["payer", "alice"], ["invoice", "bob"]]) {
    keys[role] = {
      responsePublicKey: createPublicKey(await readFile(state + "/" + node + "-response-public.pem")),
      responseKeyId: node + "-" + role + "-response-regtest-1",
    };
  }
  async function transport(role, input) {
    const raw = await compose([role + "-adapter", "node", "/app/infra/lightning-adapter/client.mjs", "--response"], input);
    const { status, headers, body } = JSON.parse(raw);
    return new Response(body, { status, headers });
  }

  // The coordinator owns the irreversible swap action. These auxiliary calls
  // create/observe the holding invoice and drive the other side of the channel.
  async function auxiliary(method, binding, operation) {
    const role = method.startsWith("/routerrpc.") ? "payer" : "invoice";
    const authorizedAt = now();
    const requestId = random();
    const signed = signLightningAuthorizationEnvelope({
      schema: "treeswap.lightning-authorization.v1", keyId, method, requestId, ...binding,
      amountSats, capacityEpoch: 1, authorizedAt, expiresAt: authorizedAt + 30, operation,
    }, privateKey);
    const response = await transport(role, JSON.stringify(signed));
    assert.ok(response.ok);
    const { body } = verifyLightningAdapterResponseEnvelope({
      envelope: await response.json(),
      publicKey: keys[role].responsePublicKey, expectedKeyId: keys[role].responseKeyId,
    });
    assert.equal(body.audit.requestId, requestId);
    assert.equal(body.audit.decision, "allowed");
    for (const [key, value] of Object.entries(binding)) assert.equal(body.audit[key], value);
    return body.result;
  }

  async function invoice(reverse) {
    const [alice, bob] = await Promise.all([info("alice"), info("bob")]);
    assert.equal(alice.block_height, bob.block_height);
    const before = await balances();
    assert.equal(before.pending, 0);
    let preimage, rawInvoice, paymentHash;
    if (reverse) {
      preimage = random();
      paymentHash = sha256(preimage);
      const result = await auxiliary("/invoicesrpc.Invoices/AddHoldInvoice", {
        paymentHash, intentDigest: random(), invoiceDigest: "0x" + "0".repeat(64),
      }, { memo: "treeswap-validation", expirySeconds: 10800, cltvExpiry: 80, isPrivate: true });
      rawInvoice = result.paymentRequest;
      assert.equal(invoiceDigest(rawInvoice), result.invoiceDigest);
    } else {
      const result = await lnd("bob", "addinvoice", "--amt=" + amountSats, "--expiry=10800", "--private");
      rawInvoice = result.payment_request;
      paymentHash = "0x" + result.r_hash.toLowerCase();
    }
    return {
      preimage, paymentHash, rawInvoice, expectedPayee: bob.identity_pubkey, height: Number(bob.block_height), before,
      payment: { paymentRequest: rawInvoice, timeoutSeconds: 30, feeLimitSats: "10" },
    };
  }

  async function dispatch({ store, action, invoice, operation, schedule }) {
    const { intentDigest, paymentHash, invoiceDigest, actionId } = action;
    const binding = { intentDigest, paymentHash, invoiceDigest };
    const reverse = action.method.endsWith("SettleInvoice");
    const role = reverse ? "invoice" : "payer";
    let pending;
    if (reverse) {
      pending = auxiliary("/routerrpc.Router/SendPaymentV2", binding, invoice.payment);
      pending.catch(() => {}); // Awaited below after the held HTLC settles.
      try {
        let accepted = false;
        for (let i = 0; i < 20; i++) {
          const lookup = await auxiliary("/invoicesrpc.Invoices/LookupInvoiceV2", binding, {});
          if (lookup.state === "ACCEPTED") {
            const held = lookup.htlcs.filter(htlc => htlc.state === "ACCEPTED");
            assert.equal(held.length, 1);
            assert.equal(lookup.paymentHash, paymentHash);
            assert.equal(lookup.valueSats, amountSats);
            assert.equal(BigInt(held[0].amountMsat), BigInt(amountSats) * 1000n);
            const currentBitcoinHeight = Number((await info("bob")).block_height);
            assert.ok(validateHeldHtlc({ schedule, observedAt: now(), currentBitcoinHeight,
              htlcExpiryHeight: Number(held[0].expiryHeight), policy }).valid);
            accepted = true;
            break;
          }
          await delay(500);
        }
        assert.ok(accepted);
      } catch {
        await auxiliary("/invoicesrpc.Invoices/CancelInvoice", binding, {});
        throw new Error("hold was not safely accepted");
      }
    }
    const { result } = await dispatchLightningAction({
      store, actionId, operation, privateKey, keyId, ...keys[role],
      adapterUrl: "http://" + role + "-adapter:3000",
      beforeSideEffect: () => assert.ok(now() < schedule.lastSafeClaimAt),
      requestImpl: (_, options) => transport(role, options.body),
    });
    const payment = reverse ? await pending : result;
    assert.equal(payment.status, "SUCCEEDED");
    assert.equal(payment.amountSats, amountSats);
    assert.equal(BigInt(payment.feeSats), 0n);
    assert.equal(payment.paymentHash, paymentHash);
    assert.equal(sha256(payment.preimage), paymentHash);
    // Wait only on observations. A payment must never be resubmitted.
    for (let attempt = 0; attempt < 8; attempt++) {
      const after = await balances();
      const payerDelta = after.payer - invoice.before.payer;
      const receiverDelta = after.receiver - invoice.before.receiver;
      if (!after.pending && payerDelta === -BigInt(amountSats) && receiverDelta === BigInt(amountSats)) {
        return { preimage: payment.preimage, payerDelta, receiverDelta };
      }
      await delay(250);
    }
    throw new Error("channel balances did not reconcile");
  }
  return { invoice, dispatch };
}

export async function withRegtest(callback, stage) {
  assert.equal(process.env.TREESWAP_ALLOW_REGTEST, "1");
  const run = (file, args) => execFileSync(file, args, { env, timeout: 600000, stdio: "ignore" });
  stage("docker");
  run("docker", ["info"]);
  stage("forge");
  run("forge", ["build", "--quiet"]);
  stage("lab");
  await mkdir(lab + "/.state", { recursive: true, mode: 0o700 });
  const state = await realpath(lab + "/.state");
  const lock = state + "/swap-validation.lock";
  await mkdir(lock, { mode: 0o700 });
  try {
    assert.ok(!(await readdir(state)).some(name => name.startsWith("validation-")));
    run("bash", [lab + "/lab.sh", "up"]);
    const adapters = await lightning(state);
    stage("settlement");
    // Mining confirmations advances Anvil time. Keep that offset out of the
    // next invoice's wall-clock expiry and never reuse a previous swap's state.
    return await callback(run => withAnvil(env, deploy => run({ state, deploy, ...adapters })));
  } finally {
    await rmdir(lock);
  }
}
