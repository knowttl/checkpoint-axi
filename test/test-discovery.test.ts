import { readdirSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, test } from "vitest";
import config from "../vitest.config.ts";

const root = new URL("../test/", import.meta.url);
const helperDirectories = new Set(["support", "fixtures"]);
const include = config.test?.include ?? [];
const testLike = /\.(test|spec|node)\./;

const files = (directory: URL, prefix: string): { path: string; helper: boolean }[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(new URL(`${entry.name}/`, directory), `${prefix}${entry.name}/`).map((file) => ({ ...file, helper: file.helper || helperDirectories.has(entry.name) }))
      : [{ path: `${prefix}${entry.name}`, helper: false }]);

export function discoveryProblems(list: { path: string; helper: boolean }[], patterns: string[]): string[] {
  return list.flatMap(({ path, helper }) => {
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (helper) return testLike.test(name) ? [`${path}: helper folder file is named like a test`] : [];
    return testLike.test(name) && !patterns.some((pattern) => matchesGlob(path, pattern))
      ? [`${path}: test file does not match the discovery pattern`] : [];
  });
}

describe("discovery guard", () => {
  test("a misnamed test file outside helper folders is named", () => {
    expect(discoveryProblems([{ path: "test/scratch.node.ts", helper: false }], ["test/**/*.test.ts"]))
      .toEqual(["test/scratch.node.ts: test file does not match the discovery pattern"]);
  });
  test("a test-named file in a helper folder is named", () => {
    expect(discoveryProblems([{ path: "test/support/scratch.node.ts", helper: true }], ["test/**/*.test.ts"]))
      .toEqual(["test/support/scratch.node.ts: helper folder file is named like a test"]);
  });
  test("a matching test file and plain helpers pass", () => {
    expect(discoveryProblems([{ path: "test/a.test.ts", helper: false }, { path: "test/support/x.ts", helper: true }], ["test/**/*.test.ts"])).toEqual([]);
  });
  test("every file under test/ is discovered by the required test command", () => {
    expect(include.length).toBeGreaterThan(0);
    expect(discoveryProblems(files(root, "test/"), include)).toEqual([]);
  });
});
