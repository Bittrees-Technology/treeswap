#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function run(command, args, extraEnv = {}) {
  process.stderr.write(`+ ${command} ${args.join(" ")}\n`);
  execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...extraEnv } });
}

const environment = argument("--environment", "fork");
const config = argument("--config", "pool.config.json");
const runs = argument("--runs", "1");
const evidence = argument("--evidence-dir", `outputs/bridge-${environment}`);
const rpc = argument("--rpc-url");
const lndCli = argument("--lnd-cli");

if (!/^[1-9][0-9]{0,2}$/.test(runs)) {
  process.stderr.write("--runs must be 1–100\n");
  process.exit(1);
}

if (environment === "regtest") {
  run(process.execPath, [
    "scripts/run-swap-validation-agent.mjs",
    "--environment", "regtest",
    "--direction", "both",
    "--runs", runs,
    "--evidence-dir", evidence,
  ]);
} else if (environment === "fork") {
  const url = rpc || process.env.MAINNET_RPC_URL;
  if (!url) {
    process.stderr.write("Set MAINNET_RPC_URL or pass --rpc-url for the real-BIT fork bridge test.\n");
    process.exit(1);
  }
  run("bash", ["scripts/run-live-bit-cross-chain-deadline-smoke.sh"], { MAINNET_RPC_URL: url });
} else if (environment === "live") {
  if (!existsSync(config)) {
    process.stderr.write(`Create ${config} from pool.config.example.json before checking live pools.\n`);
    process.exit(1);
  }
  const args = ["scripts/pool-funding.mjs", "check", "--config", config];
  if (rpc) args.push("--rpc-url", rpc);
  if (lndCli) args.push("--lnd-cli", lndCli);
  run(process.execPath, args);
  process.stderr.write(
    "Live pool preflight complete. Funding the BIT vault and Lightning channel is the remaining manual step. " +
    "Live swap execution against a real deployment is intentionally not automated by this build.\n",
  );
  process.exitCode = 2;
} else {
  process.stderr.write("--environment must be regtest, fork, or live\n");
  process.exit(1);
}
