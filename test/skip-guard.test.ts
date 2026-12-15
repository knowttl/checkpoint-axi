import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import config from "../vitest.config.ts";
import { skipProblems } from "./support/skip-guard.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

describe("skip guard", () => {
  test("skipped, pending and todo tests are named when the run is unfiltered", () => {
    expect(skipProblems([
      { name: "a.test.ts: ran", state: "passed" },
      { name: "a.test.ts: off", state: "skipped", mode: "skip" },
      { name: "a.test.ts: later", state: "skipped", mode: "todo" },
      { name: "a.test.ts: stuck", state: "pending" },
    ], false)).toEqual(["a.test.ts: off: skipped", "a.test.ts: later: todo", "a.test.ts: stuck: pending"]);
  });
  test("a name-filtered run leaves the filtered-out tests alone", () => {
    expect(skipProblems([{ name: "a.test.ts: off", state: "skipped", mode: "skip" }], true)).toEqual([]);
  });
  test("the config rejects focused tests and discovers colocated tests under src", () => {
    expect(config.test?.allowOnly).toBe(false);
    expect(config.test?.include).toEqual(expect.arrayContaining(["test/**/*.test.ts", "src/**/*.test.ts"]));
  });
});

function run(seed: string, args: string[] = []): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "skip-guard-"));
  try {
    mkdirSync(join(dir, "test/support"), { recursive: true });
    mkdirSync(join(dir, "src"));
    cpSync(join(root, "vitest.config.ts"), join(dir, "vitest.config.ts"));
    cpSync(join(root, "test/support/skip-guard.ts"), join(dir, "test/support/skip-guard.ts"));
    writeFileSync(join(dir, "test/support/deny-network.ts"), "");
    symlinkSync(join(root, "node_modules"), join(dir, "node_modules"));
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    writeFileSync(join(dir, "src/seed.test.ts"), `import { test } from "vitest";\ntest("keeps", () => {});\n${seed}\n`);
    const result = spawnSync(process.execPath, [join(root, "node_modules/vitest/vitest.mjs"), "run", ...args], {
      cwd: dir, encoding: "utf8", env: { ...process.env, CI: "" },
    });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("skip guard in a real vitest run", () => {
  test.each([
    ["skip", 'test.skip("off", () => {});', "src/seed.test.ts: off: skipped"],
    ["todo", 'test.todo("later");', "src/seed.test.ts: later: todo"],
    ["only", 'test.only("focused", () => {});', "allowOnly"],
  ])("a colocated src %s case fails the run", (_label, seed, message) => {
    const result = run(seed);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain(message);
  }, 60_000);
  test("a clean colocated src test passes and a name filter does not trip the guard", () => {
    expect(run("").status).toBe(0);
    expect(run('test("other", () => {});', ["-t", "keeps"]).status).toBe(0);
  }, 60_000);
});
