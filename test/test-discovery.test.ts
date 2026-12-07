import { readdirSync } from "node:fs";
import { expect, test } from "vitest";

const root = new URL("../test/", import.meta.url);
const helperDirectories = new Set(["support", "fixtures"]);

const files = (directory: URL, prefix = ""): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? helperDirectories.has(entry.name) ? [] : files(new URL(`${entry.name}/`, directory), `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`]);

test("every file under test/ is discovered by the required test command", () => {
  const stray = files(root).filter((file) => /\.(test|spec|node)\.[cm]?[jt]sx?$/.test(file) && !/\.test\.ts$/.test(file));
  expect(stray).toEqual([]);
});
