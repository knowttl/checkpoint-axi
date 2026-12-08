import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const gate = /(?<![.\w/-])no-mistakes(?![\w-])/i;
const rootFiles = ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "README.md"];

function markdownUnder(root: string, dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return relative(root, path) === join("docs", "design") ? [] : markdownUnder(root, path);
    return entry.name.endsWith(".md") && !/^CHANGELOG/i.test(entry.name) ? [path] : [];
  });
}

export function retiredGateOffences(rootUrl: URL): string[] {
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
