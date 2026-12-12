#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Contract, Interface, JsonRpcProvider, getAddress, isAddress } from "ethers";

const SCHEMA = "treeswap.pool-funding.v1";
const PLAN_SCHEMA = "treeswap.pool-funding-plan.v1";
const CHECK_SCHEMA = "treeswap.pool-funding-check.v1";
const ERC20 = new Interface([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function decimals() view returns (uint8)",
  "function paused() view returns (bool)",
  "function symbol() view returns (string)",
]);
const VAULT = new Interface([
  "function BIT() view returns (address)",
  "function availableBalance(address) view returns (uint256)",
  "function accountedBalance() view returns (uint256)",
  "function deposit(uint256)",
]);
const GATE = new Interface(["function isOpen() view returns (bool)"]);

function fail(message) {
  throw new TypeError(message);
}

function exactObject(value, keys, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${name} must be an object`);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) fail(`${name} must be plain data`);
  const actual = Object.keys(value).sort();
  const wanted = [...keys].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    fail(`${name} must contain exactly: ${wanted.join(", ")}`);
  }
  return value;
}

function address(value, name) {
  if (typeof value !== "string" || !isAddress(value)) fail(`${name} must be an address`);
  return getAddress(value);
}

function uintString(value, name) {
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) fail(`${name} must be a positive integer string`);
  return BigInt(value);
}

function integer(value, name, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    fail(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

export function validateConfig(value) {
  const config = exactObject(value, ["schema", "environment", "chain", "bit", "lightning", "caps"], "config");
  if (config.schema !== SCHEMA) fail(`config schema must be ${SCHEMA}`);
  if (!["live", "local-fork"].includes(config.environment)) fail("environment must be live or local-fork");
  exactObject(config.chain, ["id", "rpcUrlEnv"], "chain");
  integer(config.chain.id, "chain.id", 1, 2 ** 32 - 1);
  if (typeof config.chain.rpcUrlEnv !== "string" || !/^[A-Z][A-Z0-9_]{2,80}$/.test(config.chain.rpcUrlEnv)) {
    fail("chain.rpcUrlEnv must be an environment variable name");
  }
  exactObject(config.bit, ["token", "vault", "gate", "solver", "amountWei"], "bit");
  const bit = {
    token: address(config.bit.token, "bit.token"),
    vault: address(config.bit.vault, "bit.vault"),
    gate: address(config.bit.gate, "bit.gate"),
    solver: address(config.bit.solver, "bit.solver"),
    amountWei: uintString(config.bit.amountWei, "bit.amountWei"),
  };
  exactObject(
    config.lightning,
    ["network", "peerPubkey", "peerHost", "localAmountSats", "pushAmountSats", "private", "feeRateSatPerVbyte"],
    "lightning",
  );
  if (!["mainnet", "testnet", "signet", "regtest"].includes(config.lightning.network)) {
    fail("lightning.network is invalid");
  }
  if (typeof config.lightning.peerPubkey !== "string" || !/^0[23][0-9a-fA-F]{64}$/.test(config.lightning.peerPubkey)) {
    fail("lightning.peerPubkey must be a compressed secp256k1 public key");
  }
  if (typeof config.lightning.peerHost !== "string" || !/^[A-Za-z0-9.-]+:[0-9]{2,5}$/.test(config.lightning.peerHost)) {
    fail("lightning.peerHost must be host:port");
  }
  const localAmountSats = integer(config.lightning.localAmountSats, "lightning.localAmountSats", 20000, 16_777_215);
  const pushAmountSats = integer(config.lightning.pushAmountSats, "lightning.pushAmountSats", 0, localAmountSats);
  if (typeof config.lightning.private !== "boolean") fail("lightning.private must be a boolean");
  integer(config.lightning.feeRateSatPerVbyte, "lightning.feeRateSatPerVbyte", 1, 1000);
  exactObject(config.caps, ["maxSwapBitWei", "maxEpochBitWei", "dailySats"], "caps");
  const caps = {
    maxSwapBitWei: uintString(config.caps.maxSwapBitWei, "caps.maxSwapBitWei"),
    maxEpochBitWei: uintString(config.caps.maxEpochBitWei, "caps.maxEpochBitWei"),
    dailySats: integer(config.caps.dailySats, "caps.dailySats", 1, 16_777_215),
  };
  if (caps.maxSwapBitWei > bit.amountWei) fail("caps.maxSwapBitWei cannot exceed the funded BIT amount");
  if (caps.maxEpochBitWei > bit.amountWei) fail("caps.maxEpochBitWei cannot exceed the funded BIT amount");
  if (caps.dailySats > localAmountSats - pushAmountSats) fail("caps.dailySats cannot exceed spendable channel liquidity");
  return {
    ...config,
    bit,
    lightning: {
      ...config.lightning,
      localAmountSats,
      pushAmountSats,
    },
    caps,
  };
}

export function buildPlan(raw) {
  const config = validateConfig(raw);
  const approve = ERC20.encodeFunctionData("approve", [config.bit.vault, config.bit.amountWei]);
  const deposit = VAULT.encodeFunctionData("deposit", [config.bit.amountWei]);
  const connect = `lncli --network=${config.lightning.network} connect ${config.lightning.peerPubkey}@${config.lightning.peerHost}`;
  const push = config.lightning.pushAmountSats > 0 ? ` ${config.lightning.pushAmountSats}` : "";
  const open = `lncli --network=${config.lightning.network} openchannel --private --sat_per_vbyte=${config.lightning.feeRateSatPerVbyte} ${config.lightning.peerPubkey} ${config.lightning.localAmountSats}${push}`;
  return {
    schema: PLAN_SCHEMA,
    environment: config.environment,
    chainId: config.chain.id,
    fundingAuthorization: false,
    requiresHumanSignature: true,
    steps: [
      {
        id: "approve-bit",
        description: `Approve ${config.bit.amountWei} BIT base units to the vault`,
        to: config.bit.token,
        value: "0",
        data: approve,
      },
      {
        id: "deposit-bit",
        description: `Deposit ${config.bit.amountWei} BIT base units into the solver vault`,
        to: config.bit.vault,
        value: "0",
        data: deposit,
      },
      {
        id: "connect-lightning-peer",
        description: "Connect the solver node to the channel peer",
        command: connect,
      },
      {
        id: "open-lightning-channel",
        description: "Open the solver channel with the configured local and push amounts",
        command: open,
      },
    ],
    postChecks: [
      "vault.BIT() equals the configured token",
      "vault.availableBalance(solver) increased by the deposited amount",
      "vault.accountedBalance() reconciles with the vault token balance",
      "the Lightning channel is active and the directional balances meet the caps",
      "the open gate is closed until the reviewed activation record is signed",
    ],
  };
}

function rpcUrl(config, override) {
  const value = override || process.env[config.chain.rpcUrlEnv];
  if (!value) fail(`set ${config.chain.rpcUrlEnv} or pass --rpc-url`);
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) fail("RPC URL must be HTTPS without embedded credentials");
  return value;
}

async function readLightning(config, lndCli) {
  if (!lndCli) {
    return { checked: false, reason: "pass --lnd-cli to verify channel capacity" };
  }
  try {
    const info = JSON.parse(execFileSync(lndCli, [`--network=${config.lightning.network}`, "getinfo"], {
      encoding: "utf8",
      timeout: 15000,
      maxBuffer: 1_000_000,
    }));
    const channels = JSON.parse(execFileSync(lndCli, [`--network=${config.lightning.network}`, "listchannels"], {
      encoding: "utf8",
      timeout: 15000,
      maxBuffer: 4_000_000,
    }));
    const active = (channels.channels ?? []).filter(channel => channel.active === true);
    const localSats = active.reduce((sum, channel) => sum + Number(channel.local_balance ?? 0), 0);
    const remoteSats = active.reduce((sum, channel) => sum + Number(channel.remote_balance ?? 0), 0);
    return {
      checked: true,
      network: config.lightning.network,
      identityPubkey: info.identity_pubkey ?? null,
      syncedToChain: info.synced_to_chain === true,
      blockHeight: Number(info.block_height ?? 0),
      activeChannels: active.length,
      localSats,
      remoteSats,
    };
  } catch {
    return { checked: false, reason: "lncli verification failed; check the node, network, and credentials" };
  }
}

export async function checkPool(raw, options = {}) {
  const config = validateConfig(raw);
  const provider = new JsonRpcProvider(rpcUrl(config, options.rpcUrl), config.chain.id, {
    staticNetwork: true,
    cacheTimeout: -1,
  });
  try {
    const network = await provider.getNetwork();
    if (Number(network.chainId) !== config.chain.id) fail("RPC chain ID does not match the config");
    const token = new Contract(config.bit.token, ERC20, provider);
    const vault = new Contract(config.bit.vault, VAULT, provider);
    const gate = new Contract(config.bit.gate, GATE, provider);
    const [tokenCode, vaultCode, gateCode] = await Promise.all([
      provider.getCode(config.bit.token),
      provider.getCode(config.bit.vault),
      provider.getCode(config.bit.gate),
    ]);
    if (tokenCode === "0x") fail("configured BIT token has no code on this chain");
    if (vaultCode === "0x") fail("configured vault has no code on this chain");
    if (gateCode === "0x") fail("configured gate has no code on this chain");
    const [symbol, decimals, paused, solverBalance, allowance, vaultBit, available, accounted, gateOpen] =
      await Promise.all([
        token.symbol(),
        token.decimals(),
        token.paused(),
        token.balanceOf(config.bit.solver),
        token.allowance(config.bit.solver, config.bit.vault),
        vault.BIT(),
        vault.availableBalance(config.bit.solver),
        vault.accountedBalance(),
        gate.isOpen(),
      ]);
    const bit = {
      symbol,
      decimals: Number(decimals),
      paused,
      solverBalanceWei: solverBalance.toString(),
      allowanceWei: allowance.toString(),
      vaultBit: getAddress(vaultBit),
      availableWei: available.toString(),
      accountedWei: accounted.toString(),
      gateOpen,
    };
    const lightning = await readLightning(config, options.lndCli);
    const reasons = [];
    if (paused) reasons.push("BIT is paused");
    if (bit.vaultBit !== config.bit.token) reasons.push("vault BIT does not match the configured token");
    if (solverBalance < config.bit.amountWei) reasons.push("solver BIT balance is below the requested funding amount");
    if (allowance < config.bit.amountWei) reasons.push("solver BIT allowance is below the requested funding amount");
    if (available < config.caps.maxSwapBitWei) reasons.push("vault available balance is below the per-swap cap");
    if (!gateOpen) reasons.push("open gate is closed; funding is safe, testing is not yet open");
    if (!lightning.checked) reasons.push("Lightning capacity was not verified");
    else {
      if (!lightning.syncedToChain) reasons.push("Lightning node is not synced to chain");
      if (lightning.activeChannels < 1) reasons.push("no active Lightning channel");
      if (lightning.localSats < config.lightning.localAmountSats - config.lightning.pushAmountSats) {
        reasons.push("Lightning local balance is below the configured spendable amount");
      }
    }
    return {
      schema: CHECK_SCHEMA,
      chainId: config.chain.id,
      bit,
      lightning,
      readyToFund:
        !paused &&
        bit.vaultBit === config.bit.token &&
        solverBalance >= config.bit.amountWei &&
        allowance >= config.bit.amountWei,
      readyToTest:
        !paused &&
        bit.vaultBit === config.bit.token &&
        available >= config.caps.maxSwapBitWei &&
        gateOpen &&
        lightning.checked &&
        lightning.syncedToChain &&
        lightning.activeChannels > 0 &&
        lightning.localSats >= config.lightning.localAmountSats - config.lightning.pushAmountSats,
      reasons,
      fundingAuthorization: false,
    };
  } finally {
    provider.destroy();
  }
}

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function readConfig(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

async function main() {
  const action = process.argv[2];
  if (!["plan", "check"].includes(action)) {
    process.stderr.write("Usage: pool-funding.mjs plan|check --config <file> [--rpc-url <url>] [--lnd-cli <path>] [--out <file>]\n");
    process.exitCode = 1;
    return;
  }
  const configPath = argument("--config");
  if (!configPath) fail("--config is required");
  const raw = readConfig(configPath);
  const result = action === "plan"
    ? buildPlan(raw)
    : await checkPool(raw, { rpcUrl: argument("--rpc-url"), lndCli: argument("--lnd-cli") });
  const out = argument("--out");
  if (out) {
    writeFileSync(out, JSON.stringify(result, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    process.stderr.write(`Wrote ${out}\n`);
  } else {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "pool funding failed"}\n`);
    process.exitCode = 1;
  }
}
