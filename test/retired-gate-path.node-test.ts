import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { retiredGateOffences } from "./support/retired-gate.ts";

test("the scan finds offences in a checkout path containing a space", () => {
  const root = mkdtempSync(join(tmpdir(), "retired gate "));
  try {
    mkdirSync(join(root, "docs"));
    writeFileSync(join(root, "AGENTS.md"), "ok\nThe no-mistakes gate runs here.\n");
    writeFileSync(join(root, "docs", "a.md"), "no-mistakes\n");
    writeFileSync(join(root, ".no-mistakes.yaml"), "x: 1\n");
    assert.deepEqual(retiredGateOffences(pathToFileURL(`${root}/`)), ["AGENTS.md:2", "docs/a.md:1", ".no-mistakes.yaml exists"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
