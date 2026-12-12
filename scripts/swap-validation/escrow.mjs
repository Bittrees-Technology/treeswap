import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { ContractFactory, JsonRpcProvider, Wallet, keccak256, sha256 } from "ethers";
import { amounts } from "./evidence.mjs";

const principal = BigInt(amounts.bitWei);
const risk = {
  maxFeeBps: 500, maxPriceDeviationBps: 2500, referenceSatsPerBit: 100, epochDuration: 86400,
  minSettlementWindow: 600, minClaimBuffer: 2616, maxLockDuration: 172800,
  maxSwapAmount: principal, maxEpochVolume: 10n * principal,
};

async function send(transaction) {
  const receipt = await (await transaction).wait();
  assert.equal(receipt.status, 1);
  return receipt;
}

async function deploySwap(provider, { user, solver, reverse }) {
  const admin = Wallet.createRandom().connect(provider);
  const collector = Wallet.createRandom().address;
  const sender = user.connect(provider);
  const funder = reverse ? solver.connect(provider) : sender;
  for (const actor of [admin, sender, solver]) {
    await provider.send("anvil_setBalance", [actor.address, "0x56bc75e2d63100000"]);
  }
  async function deploy(name, args = [], file = name) {
    const url = new URL(`../../contracts/out/${file}.sol/${name}.json`, import.meta.url);
    const artifact = JSON.parse(await readFile(url, "utf8"));
    const instance = await new ContractFactory(artifact.abi, artifact.bytecode.object, admin).deploy(...args);
    await instance.waitForDeployment();
    return instance;
  }
  const token = await deploy("MockBit", [], "TestBase");
  const gate = await deploy("MockOpenGate", [], "TestBase");
  const registry = await deploy("TreeSwapPaymentHashRegistry", [admin.address]);
  const args = [token.target, collector, gate.target, registry.target, risk];
  const vault = await deploy("TreeSwapBitVault", args);
  const escrow = await deploy("TreeSwapUserEscrow", args);
  for (const instance of [vault, escrow]) await send(registry.registerEscrow(instance.target));
  await send(registry.seal());
  const selected = reverse ? vault : escrow;
  const contract = selected.target;
  const codeHash = keccak256(await provider.getCode(contract));
  await send(token.mint(funder.address, principal));
  assert.equal(await token.balanceOf(funder.address), principal);
  await send(token.connect(funder).approve(contract, principal));
  if (reverse) await send(vault.connect(funder).deposit(principal));

  async function observe(receipt) {
    const block = await provider.getBlock(receipt.blockNumber);
    assert.equal(block.hash, receipt.blockHash);
    assert.equal(keccak256(await provider.getCode(contract)), codeHash);
    const latestBlock = await provider.getBlockNumber();
    assert.ok(latestBlock - receipt.blockNumber >= 11);
    // Anvil has no independent consensus. Model finality at twelve blocks.
    return { latestBlock, finalizedBlock: latestBlock - 11, canonicalBlockHash: block.hash };
  }

  return {
    contract, codeHash, observe,
    async open(bound) {
      assert.equal(bound.contractToAddress.toLowerCase(), contract.toLowerCase());
      assert.equal(bound.contractBitAmount, amounts.bitWei);
      assert.equal(bound.contractFeeBitAmount, amounts.feeBitWei);
      const receipt = await send(sender.sendTransaction({ to: contract, data: bound.contractCalldata }));
      await provider.send("anvil_mine", ["0xb"]);
      assert.equal(await selected.swapState(bound.contractQuoteId), 1n);
      assert.equal(await token.balanceOf(contract), principal);
      return receipt;
    },
    async claim(bound, preimage) {
      assert.equal(sha256(preimage), bound.paymentHash);
      const receipt = await send(selected.claim(bound.contractQuoteId, preimage));
      await provider.send("anvil_mine", ["0xb"]);
      await observe(receipt);
      assert.equal(await selected.swapState(bound.contractQuoteId), 2n);
      assert.equal(await vault.accountedBalance(), 0n);
      return {
        user: await token.balanceOf(user.address), solver: await token.balanceOf(solver.address),
        escrow: await token.balanceOf(vault.target) + await token.balanceOf(escrow.target),
        collector: await token.balanceOf(collector),
      };
    },
  };
}

export async function withAnvil(env, callback) {
  // Obtain the OS-assigned port from our own child. No external RPC, fork or key input.
  const child = spawn("anvil", ["--host", "127.0.0.1", "--port", "0", "--chain-id", "31337", "--accounts", "0"],
    { env, stdio: ["ignore", "pipe", "ignore"] });
  const lines = createInterface({ input: child.stdout });
  let provider;
  const timer = setTimeout(() => child.kill(), 15000);
  child.once("error", () => lines.close());
  try {
    for await (const line of lines) {
      const match = /Listening on 127\.0\.0\.1:(\d+)/.exec(line);
      if (!match) continue;
      clearTimeout(timer);
      provider = new JsonRpcProvider("http://127.0.0.1:" + match[1], 31337, { cacheTimeout: -1, staticNetwork: true });
      provider.pollingInterval = 100;
      assert.equal(await provider.send("eth_chainId", []), "0x7a69");
      assert.match(await provider.send("web3_clientVersion", []), /anvil/i);
      return await callback(options => deploySwap(provider, options));
    }
    throw new Error("local Anvil unavailable");
  } finally {
    clearTimeout(timer);
    provider?.destroy();
    child.kill();
    lines.close();
  }
}
