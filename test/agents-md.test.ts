import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const skipped = new Set([".git", "node_modules", "testdata"]);
const titles = [
  "Audit before editing.",
  "Enforce the constraint ladder.",
  "Prove checks before trusting them.",
  "Verify real behaviour.",
  "Match ceremony to stakes.",
  "Derive the design from observable contracts.",
];
const ruleSentences = [
  "Write and review every test against these rules.",
  "Trust upstream invariants: do not test states that types, schemas or database constraints already rule out.",
  "Assert outcomes from an agreed source",
  "Mock only true external boundaries",
  "Test through the public interface: no private helpers",
  "Every assertion must be able to fail when the behaviour breaks",
];
const marker = "BEGIN canonical test-quality rules";
const pointers = [
  "Read the canonical test-quality rules in the verification skill.",
  "**Test quality.** See docs/testing.md.",
  "Follow the bstack Non-negotiables in /bstack-mode.",
];
const requiredPointers = [pointers[0], pointers[2]] as string[];

const count = (text: string, needles: string[]): number => needles.filter((needle) => text.includes(needle)).length;

function lineCount(text: string): number {
  const all = text.split("\n");
  return (all[all.length - 1] === "" ? all.slice(0, -1) : all).length;
}

function withinBudget(text: string): boolean {
  return Buffer.byteLength(text, "utf8") < 4096 && lineCount(text) < 25;
}

function fileWithinBudget(path: string): boolean {
  const raw = readFileSync(path);
  return raw.length < 4096 && lineCount(raw.toString("utf8")) < 25;
}

const linesWith = (text: string, needles: string[]): number =>
  text.split("\n").filter((line) => needles.some((needle) => line.includes(needle))).length;

function pastesBstack(text: string): boolean {
  return count(text, titles) >= 2 || linesWith(text, titles) >= 2 || count(text, ruleSentences) >= 2 || text.includes(marker);
}

function agentsProblems(text: string): string[] {
  return [...(withinBudget(text) ? [] : ["over budget"]), ...(pastesBstack(text) ? ["pasted bstack text"] : [])];
}

function agentsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return skipped.has(entry.name) ? [] : agentsFiles(join(dir, entry.name));
    return entry.name === "AGENTS.md" ? [join(dir, entry.name)] : [];
  });
}

const rootText = readFileSync(join(root, "AGENTS.md"), "utf8");

describe("budget", () => {
  test("4095 bytes passes", () => expect(withinBudget("a".repeat(4095))).toBe(true));
  test("4096 bytes fails", () => expect(withinBudget("a".repeat(4096))).toBe(false));
  test("24 lines passes", () => expect(withinBudget("a\n".repeat(24))).toBe(true));
  test("25 lines fails", () => expect(withinBudget("a\n".repeat(25))).toBe(false));
  test("trailing blank lines padded to 25 lines fail", () => expect(withinBudget(`a${"\n".repeat(25)}`)).toBe(false));
  test("the root AGENTS.md stays within the budget", () => expect(fileWithinBudget(join(root, "AGENTS.md"))).toBe(true));
  test("a file of 4095 raw bytes that are not valid UTF-8 passes", () => {
    const dir = mkdtempSync(join(tmpdir(), "checkpoint-axi-budget-"));
    try {
      writeFileSync(join(dir, "AGENTS.md"), Buffer.alloc(4095, 0xff));
      expect(fileWithinBudget(join(dir, "AGENTS.md"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("raw buffer budget", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "checkpoint-axi-budget-"));
  const onDisk = (raw: Buffer): boolean => {
    const d = dir();
    try {
      writeFileSync(join(d, "AGENTS.md"), raw);
      return fileWithinBudget(join(d, "AGENTS.md"));
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  };
  test("raw 4096 bytes of non-ASCII content fail", () => {
    expect(bufferWithinBudget(Buffer.from("é".repeat(2048), "utf8"))).toBe(false);
  });
  test("raw 4095 bytes pass", () => expect(bufferWithinBudget(Buffer.alloc(4095, 0x61))).toBe(true));
  test("raw 4096 bytes fail", () => expect(bufferWithinBudget(Buffer.alloc(4096, 0x61))).toBe(false));
  test("raw 24 lines pass", () => expect(bufferWithinBudget(Buffer.from("a\n".repeat(24)))).toBe(true));
  test("raw 25 lines fail", () => expect(bufferWithinBudget(Buffer.from("a\n".repeat(25)))).toBe(false));
  test("raw trailing blank lines padded to 25 lines fail", () => {
    expect(bufferWithinBudget(Buffer.from(`a${"\n".repeat(25)}`))).toBe(false);
  });
  test("raw invalid UTF-8 of 4095 bytes passes", () => expect(bufferWithinBudget(Buffer.alloc(4095, 0xff))).toBe(true));
  test("a 25-line file read from disk fails", () => expect(onDisk(Buffer.from("a\n".repeat(25)))).toBe(false));
  test("a 4096-byte file read from disk fails", () => expect(onDisk(Buffer.from("é".repeat(2048), "utf8"))).toBe(false));
});

describe("pasted bstack text by content", () => {
  test("pasted rules without any HTML comment fail", () => {
    expect(pastesBstack(ruleSentences.slice(0, 2).join("\n"))).toBe(true);
  });
  test("two pasted Non-negotiable lines fail", () => {
    expect(pastesBstack("1. **Audit before editing.** x\n2. **Verify real behaviour.** y\n")).toBe(true);
  });
  test("the same title on two lines fails", () => {
    expect(pastesBstack("Audit before editing.\nAudit before editing.\n")).toBe(true);
  });
  test("the begin marker fails", () => expect(pastesBstack(`x ${marker} y`)).toBe(true));
  test("one Non-negotiable title alone passes", () => expect(pastesBstack("Audit before editing.\n")).toBe(false));
  test("the three pointer lines pass", () => expect(pastesBstack(pointers.join("\n"))).toBe(false));
  test("the three pointer lines fit the budget and have no pasted text", () => {
    expect(agentsProblems(pointers.join("\n"))).toEqual([]);
  });
  test("every AGENTS.md in the repo has no pasted bstack text", () => {
    const files = agentsFiles(root);
    expect(files).toContain(join(root, "AGENTS.md"));
    for (const file of files) expect(pastesBstack(readFileSync(file, "utf8")), file).toBe(false);
  });
});

describe("required pointers", () => {
  test("the verification skill pointer is present", () => expect(rootText).toContain(requiredPointers[0]));
  test("the bstack-mode pointer is present", () => expect(rootText).toContain(requiredPointers[1]));
});

describe("forbidden lines", () => {
  test("Tests are never required first", () => expect(rootText).not.toContain("Tests are never required first"));
  test("canonical source revision line", () => expect(rootText).not.toContain("Canonical source: knowttl/bstack"));
  test("the begin marker", () => expect(rootText).not.toContain(marker));
  test("pasted rules lead sentence", () => expect(rootText).not.toContain(ruleSentences[0]));
  test("pasted upstream invariants rule", () => expect(rootText).not.toContain(ruleSentences[1]));
  test("pasted public interface rule", () => expect(rootText).not.toContain(ruleSentences[4]));
});
