import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const guard = fileURLToPath(new URL("../test/support/deny-network.ts", import.meta.url));

for (const [entry, ...args] of [
  ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"],
  ["node_modules/typescript/bin/tsc", "--noEmit", "-p", "tsconfig.tooling.json"],
  ["node_modules/vitest/vitest.mjs", "run"],
  ["test/retired-gate-path.node-test.ts"],
] as [string, ...string[]][]) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(`../${entry}`, import.meta.url)), ...args], {
    cwd: root, stdio: "inherit", env: { ...process.env,
      ...(entry.includes("vitest") ? { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${guard}`.trim() } : {}) },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
}
