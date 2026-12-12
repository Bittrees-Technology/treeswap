#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { directions, outcomes } from "./swap-validation/evidence.mjs";
import { runSwap } from "./swap-validation/run.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const root = fileURLToPath(new URL("../", import.meta.url));
const options = Object.fromEntries(["direction", "runs", "environment", "evidence-dir", "fault", "index"]
  .map(name => [name, { type: "string" }]));
options["dry-run"] = { type: "boolean" };

async function main() {
  const { values, tokens } = parseArgs({ options, tokens: true });
  assert.equal(tokens.length, Object.keys(values).length);
  const { direction = "both", environment = "regtest", runs = "1", index = "1", fault = "happy" } = values;
  const dry = values["dry-run"] === true;
  const target = values["evidence-dir"];
  assert.ok(target && environment === "regtest" && [...directions, "both"].includes(direction));
  assert.match(runs, /^(?:[1-9]\d?|100)$/);
  assert.match(index, /^(?:[1-9]\d?|100)$/);
  assert.ok(Number(index) + Number(runs) <= 101);
  assert.ok(fault === "all" || Object.hasOwn(outcomes, fault));
  if (!dry && (process.env.TREESWAP_ALLOW_REGTEST !== "1" || fault !== "happy")) {
    throw new Error("gate");
  }
  assert.equal(git("rev-parse", "--show-toplevel"), root.slice(0, -1));
  const sourceCommit = git("rev-parse", "HEAD");
  assert.match(sourceCommit, /^[0-9a-f]{40}$/);
  const dirty = Boolean(git("status", "--porcelain", "--untracked-files=normal"));
  assert.ok(dry || !dirty);
  const mode = dry ? "dry-run" : "local-lnd-anvil";
  const scenarios = fault === "all" ? Object.keys(outcomes).filter(name => name !== "happy") : [fault];
  const selected = direction === "both" ? directions : [direction];
  const manifest = {
    mode, sourceCommit, dirty, node: process.version, environment, fundingAuthorization: false,
    requested: selected.length * scenarios.length * Number(runs), completed: [], status: "running",
  };
  const write = (file, value) => writeFile(join(target, file), JSON.stringify(value, null, 2) + "\n",
    { flag: "wx", mode: 0o600 });
  await mkdir(target, { recursive: true, mode: 0o700 });
  await write("campaign-start.json", manifest);
  const seen = new Set();
  async function campaign(withEnvironment) {
    for (const direction of selected) {
      for (const scenario of scenarios) {
        for (let i = Number(index); i < Number(index) + Number(runs); i++) {
          const prefix = dry ? "" : "TREESWAP_ALLOW_REGTEST=1 ";
          const command = prefix + "node scripts/run-swap-validation-agent.mjs" + (dry ? " --dry-run" : "")
            + " --environment regtest --direction " + direction + " --runs 1 --index " + i
            + " --fault " + scenario + " --evidence-dir outputs/replay-" + direction + "-" + scenario + "-" + i;
          manifest.current = { direction, scenario, index: i, command };
          const record = await withEnvironment(live => runSwap({ sourceCommit, direction, index: i, scenario, live }));
          assert.ok(!seen.has(record.paymentHash));
          seen.add(record.paymentHash);
          const file = mode + "-" + record.runId + ".json";
          await write(file, record);
          manifest.completed.push({ ...manifest.current, file });
          delete manifest.current;
        }
      }
    }
  }
  try {
    if (dry) await campaign(run => run(null));
    else {
      const { withRegtest } = await import("./swap-validation/regtest.mjs");
      await withRegtest(campaign, stage => { manifest.stage = stage; });
    }
    assert.equal(manifest.completed.length, manifest.requested);
    assert.equal(git("rev-parse", "HEAD"), sourceCommit);
    manifest.status = "passed";
  } catch {
    manifest.status = "halted";
    throw new Error("halt");
  } finally {
    await write("campaign.json", manifest);
  }
  console.log(`${mode} passed ${manifest.completed.length}/${manifest.requested}, 0 nonterminal, 0 unexplained balances`);
}

main().catch(error => {
  // Child-process errors, invoices, RPC bodies and assertion values are never logged.
  console.error(error.message === "gate"
    ? "Regtest requires TREESWAP_ALLOW_REGTEST=1. Fault campaigns require --dry-run."
    : "Validation halted. Check arguments, source, prerequisites and a fresh --evidence-dir. No retries.");
  process.exitCode = 1;
});
