import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const skipped = new Set([".git", "node_modules", "testdata"]);
const ruleHeadings = [
  "Audit before editing.",
  "Enforce the constraint ladder.",
  "Prove checks before trusting them.",
  "Verify real behaviour.",
  "Match ceremony to stakes.",
  "Derive the design from observable contracts.",
];
const marker = "BEGIN canonical test-quality rules";

function lines(text: string): string[] {
  const all = text.split("\n");
  return all[all.length - 1] === "" ? all.slice(0, -1) : all;
}

function headingLineCount(text: string): number {
  return lines(text).filter((line) => ruleHeadings.some((heading) => line.includes(heading))).length;
}

function hasMarker(text: string): boolean {
  return lines(text).some((line) => line.includes(marker));
}

function overBudget(text: string): boolean {
  return lines(text).length >= 25 || Buffer.byteLength(text, "utf8") > 4096;
}

function agentsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return skipped.has(entry.name) ? [] : agentsFiles(join(dir, entry.name));
    return entry.name === "AGENTS.md" ? [join(dir, entry.name)] : [];
  });
}

test("two rule heading lines in one file fail", () => {
  expect(headingLineCount("Audit before editing.\nVerify real behaviour.\n")).toBe(2);
  expect(headingLineCount("Audit before editing.\n")).toBe(1);
});

test("the canonical begin marker line fails", () => {
  expect(hasMarker("x\n<!-- BEGIN canonical test-quality rules -->\n")).toBe(true);
  expect(hasMarker("x\n")).toBe(false);
});

test("25 lines or more than 4096 bytes fails the budget", () => {
  expect(overBudget("a\n".repeat(25))).toBe(true);
  expect(overBudget("a\n".repeat(24))).toBe(false);
  expect(overBudget("a".repeat(4097))).toBe(true);
});

test("ordinary pointer lines pass every rule", () => {
  const pointers = [
    "Read the canonical test-quality rules in the verification skill.",
    "**Test quality.** See docs/testing.md.",
    "Follow the bstack Non-negotiables in /bstack-mode.",
  ].join("\n");
  expect(headingLineCount(pointers)).toBeLessThan(2);
  expect(hasMarker(pointers)).toBe(false);
  expect(overBudget(pointers)).toBe(false);
});

test("every AGENTS.md in the repo passes the heading and marker rules", () => {
  const files = agentsFiles(root);
  expect(files).toContain(join(root, "AGENTS.md"));
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    expect(headingLineCount(text), file).toBeLessThan(2);
    expect(hasMarker(text), file).toBe(false);
  }
});

test("the root AGENTS.md stays within the budget", () => {
  expect(overBudget(readFileSync(join(root, "AGENTS.md"), "utf8"))).toBe(false);
});
