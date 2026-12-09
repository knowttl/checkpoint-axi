import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "vitest";

const name = ["no", "mistakes"].join("-");
const gate = /(?<![\w/-])no-mistakes(?![\w-])/i;
const rootFiles = ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "README.md"];

function markdownUnder(root: string, dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return relative(root, path) === join("docs", "design") ? [] : markdownUnder(root, path);
    return /\.(md|markdown)$/i.test(entry.name) && !/^CHANGELOG(\.[^.]+)?$/i.test(entry.name) ? [path] : [];
  });
}

function retiredGateOffences(rootUrl: URL): string[] {
  const root = fileURLToPath(rootUrl);
  const files = [
    ...rootFiles.map((name) => join(root, name)).filter(existsSync),
    ...(existsSync(join(root, "docs")) ? markdownUnder(root, join(root, "docs")) : []),
  ];
  const offences = files.flatMap((file) => readFileSync(file, "utf8").split("\n")
    .flatMap((line, index) => gate.test(line) ? [`${relative(root, file).split(sep).join("/")}:${index + 1}`] : []));
  if (existsSync(join(root, ".no-mistakes.yaml"))) offences.push(".no-mistakes.yaml exists");
  return offences;
}

test("the retired gate is not described and its config is absent", () => {
  expect(retiredGateOffences(new URL("../", import.meta.url))).toEqual([]);
});

test("the retired gate scan finds offences in a checkout path containing a space", () => {
  const root = mkdtempSync(join(tmpdir(), "retired gate "));
  try {
    mkdirSync(join(root, "docs"));
    writeFileSync(join(root, "AGENTS.md"), `ok\nThe ${name} gate runs here.\n`);
    writeFileSync(join(root, "docs", "a.md"), `${name}\n`);
    writeFileSync(join(root, `.${name}.yaml`), "x: 1\n");
    expect(retiredGateOffences(pathToFileURL(`${root}/`))).toEqual(["AGENTS.md:2", "docs/a.md:1", `.${name}.yaml exists`]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the retired gate scan flags a dotted name, any Markdown extension and only real changelog files", () => {
  const root = mkdtempSync(join(tmpdir(), "retired-gate-"));
  try {
    mkdirSync(join(root, "docs", "design"), { recursive: true });
    writeFileSync(join(root, "README.md"), `See .${name}.yaml for details.\n`);
    writeFileSync(join(root, "docs", "Guide.MARKDOWN"), `${name}\n`);
    writeFileSync(join(root, "docs", "CHANGELOG"), `${name}\n`);
    writeFileSync(join(root, "docs", "CHANGELOG.md"), `${name}\n`);
    writeFileSync(join(root, "docs", "Changelog.markdown"), `${name}\n`);
    writeFileSync(join(root, "docs", "CHANGELOG-notes.md"), `${name}\n`);
    writeFileSync(join(root, "docs", "design", "x.md"), `${name}\n`);
    expect(retiredGateOffences(pathToFileURL(`${root}/`)).sort()).toEqual(
      ["README.md:1", "docs/CHANGELOG-notes.md:1", "docs/Guide.MARKDOWN:1"].sort(),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the guard source names the retired gate on only its two scan lines", () => {
  const named = new RegExp(["no", "mistakes"].join("-"), "i");
  const lines = readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((line) => named.test(line));
  expect(lines).toHaveLength(2);
});
