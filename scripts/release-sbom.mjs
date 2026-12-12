import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const npm = process.env.npm_execpath;
if (!npm || execFileSync(process.execPath, [npm, "--version"], { encoding: "utf8" }).trim() !== "11.19.0") {
  throw new Error("Run npm run sbom with npm 11.19.0 (older npm can emit duplicate component IDs)");
}

function generate(directory) {
  const lock = JSON.parse(readFileSync(join(directory, "package-lock.json"), "utf8"));
  const bom = JSON.parse(execFileSync(process.execPath, [
    npm, "sbom", "--offline", "--package-lock-only", "--sbom-format=cyclonedx",
    "--include=dev", "--include=optional", "--include=peer",
  ], { cwd: directory, maxBuffer: 16 * 1024 * 1024 }));

  // npm infers the root name from the directory and generates fresh IDs and times.
  delete bom.serialNumber;
  delete bom.metadata.timestamp;
  bom.metadata.component.name = lock.name;
  const ids = new Set([bom.metadata.component, ...bom.components].map((item) => item["bom-ref"]));
  const refs = new Set(bom.dependencies.map((edge) => edge.ref));
  if (bom.bomFormat !== "CycloneDX" || !bom.components.length ||
      ids.size !== bom.components.length + 1 || refs.size !== bom.dependencies.length ||
      ids.size !== refs.size || !ids.has(lock.name + "@" + lock.version) ||
      bom.dependencies.some(({ ref, dependsOn }) => !ids.has(ref) || dependsOn.some((id) => !ids.has(id)))) {
    throw new Error("Invalid SBOM graph for " + directory);
  }
  return JSON.stringify(bom, null, 2) + "\n";
}

const files = [
  ["treeswap.cdx.json", generate(".")],
  ["coordinator-runtime.cdx.json", generate("infra/coordinator/runtime")],
];
mkdirSync("outputs", { recursive: true });
const checksums = files.map(([name, data]) => {
  writeFileSync(join("outputs", name), data);
  return createHash("sha256").update(data).digest("hex") + "  " + name;
});
writeFileSync("outputs/SHA256SUMS", checksums.join("\n") + "\n");
console.log(checksums.join("\n"));
