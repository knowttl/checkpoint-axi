import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const path = new URL("../AGENTS.md", import.meta.url);
const text = readFileSync(path, "utf8");

test("AGENTS.md stays under the line and byte budget", () => {
  expect(text.split("\n").filter((line, index, all) => index < all.length - 1 || line !== "").length).toBeLessThan(25);
  expect(Buffer.byteLength(text, "utf8")).toBeLessThan(4096);
});

test("AGENTS.md has no pasted bstack Non-negotiables", () => {
  expect(text).not.toMatch(/non-negotiables/i);
});

test("AGENTS.md has no pasted canonical test-quality block", () => {
  expect(text).not.toMatch(/test[- ]quality/i);
  expect(text).not.toMatch(/\bmutation\b/i);
});

test("AGENTS.md never says tests are not required first", () => {
  expect(text).not.toMatch(/tests?\s+(are|is)\s+never\s+required\s+first/i);
  expect(text).not.toMatch(/never\s+(ask|require)[^\n]*tests?[^\n]*first/i);
});
