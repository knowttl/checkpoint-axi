import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "vitest";

const root = new URL("../", import.meta.url).pathname;
const gate = /(?<![.\w/-])no-mistakes(?![\w-])/i;
const rootFiles = ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "README.md"];

function markdownUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return relative(root, path) === join("docs", "design") ? [] : markdownUnder(path);
    return entry.name.endsWith(".md") && !/^CHANGELOG/i.test(entry.name) ? [path] : [];
  });
}

test("the retired gate is not described and its config is absent", () => {
  const files = [
    ...rootFiles.map((name) => join(root, name)).filter(existsSync),
    ...(existsSync(join(root, "docs")) ? markdownUnder(join(root, "docs")) : []),
  ];
  const offences = files.flatMap((file) => readFileSync(file, "utf8").split("\n")
    .flatMap((line, index) => gate.test(line) ? [`${relative(root, file).split(sep).join("/")}:${index + 1}`] : []));
  if (existsSync(join(root, ".no-mistakes.yaml"))) offences.push(".no-mistakes.yaml exists");
  expect(offences).toEqual([]);
});
