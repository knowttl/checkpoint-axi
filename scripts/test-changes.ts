import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const FULL_SUITE_FILES = new Set([
  "package.json",
  "pnpm-lock.yaml",
  ".no-mistakes.yaml",
  "axi-credential.schema.json",
  "src/cli.ts",
  "src/local-commands.ts",
  "src/catalogue.ts",
  "src/profiles.ts",
  "src/private-file.ts",
  "src/redact.ts",
  "src/regions.ts",
  "src/transport.ts",
  "src/response-diagnostics.ts",
  "src/response-invalid.ts",
  "src/setup-hooks.ts",
]);
const FULL_SUITE_PATTERNS = [
  /^tsconfig[^/]*\.json$/,
  /^vitest\.config\.[^/]+$/,
  /^bin\//,
  /^scripts\//,
  /^inventory\//,
  /^test\/(support|fixtures)\//,
];
const DOCS_ONLY_PATTERN = /^(?:(?:README|AGENTS|CLAUDE|CONTRIBUTING|SECURITY|CHANGELOG|LICENSE)(?:\.md)?|(?:docs|skills)\/.+\.md)$/;
const SELECTABLE_CODE_PATTERN = /^(?:src\/[^/]+\.ts|test\/.+\.test\.ts)$/;

function git(args: string[]) {
  const result = spawnSync("git", args, { encoding: "utf8", cwd: root });
  if (result.error || result.status !== 0) throw new Error(`Cannot compute changed files: git ${args.join(" ")} failed`);
  return result.stdout;
}

function isDocsOnly(path: string) {
  return DOCS_ONLY_PATTERN.test(path);
}

function isFullFallback(path: string) {
  if (FULL_SUITE_FILES.has(path) || FULL_SUITE_PATTERNS.some((pattern) => pattern.test(path))) return true;
  if (!existsSync(new URL(`../${path}`, import.meta.url))) return true;
  return !isDocsOnly(path) && !SELECTABLE_CODE_PATTERN.test(path);
}

try {
  const selective = process.argv.includes("--selective");
  const forcedFull = process.argv.includes("--full");
  const planOnly = process.argv.includes("--plan");
  const baseline = ["test/packaged-cli.test.ts", "test/profiles.test.ts", "test/network-guard.test.ts", "test/identifiers.test.ts"];
  if (!selective && baseline.some((path) => !existsSync(new URL(`../${path}`, import.meta.url)))) {
    throw new Error("Required safety baseline is missing");
  }

  let changed: string[] = [];
  if (!forcedFull) {
    const base = git(["merge-base", "origin/main", "HEAD"]).trim();
    if (!base) throw new Error("Cannot compute changed files: merge base is empty");
    changed = [...new Set([
      ...git(["diff", "--no-renames", "--name-only", "-z", base, "--"]).split("\0"),
      ...git(["ls-files", "--others", "--exclude-standard", "-z"]).split("\0"),
    ].filter(Boolean))];
  }

  let mode: "full-suite" | "affected-only" | "docs-only" | "no-changes";
  let vitestArgs: string[];
  let fallbackReasons: string[] = [];

  if (forcedFull) {
    mode = "full-suite";
    vitestArgs = ["run"];
  } else if (selective && changed.length === 0) {
    mode = "no-changes";
    vitestArgs = [];
  } else if (selective && changed.every(isDocsOnly)) {
    mode = "docs-only";
    vitestArgs = [];
  } else {
    fallbackReasons = changed.filter(isFullFallback);
    if (fallbackReasons.length > 0) {
      mode = "full-suite";
      vitestArgs = ["run"];
    } else if (selective) {
      const targets = changed.filter((path) => !isDocsOnly(path));
      mode = "affected-only";
      vitestArgs = ["related", "--run", ...targets];
    } else {
      mode = "affected-only";
      vitestArgs = ["related", "--run", ...new Set([...changed, ...baseline])];
    }
  }

  if (mode === "no-changes") {
    console.log("Test mode: no-changes; skipping tests (no files changed against origin/main)");
  } else if (mode === "docs-only") {
    console.log("Test mode: docs-only; skipping tests (only documentation files changed)");
  } else if (selective) {
    const detail = mode === "full-suite"
      ? `fallback: ${fallbackReasons.join(", ")}`
      : `targets: ${vitestArgs.slice(2).join(", ")}`;
    console.log(`Test mode: ${mode}; ${detail}`);
  } else {
    console.log(`Test mode: ${mode}; baseline: ${baseline.join(", ")}`);
  }

  if (planOnly) {
    console.log(JSON.stringify({ mode, changed, baseline: selective ? [] : baseline, fallbackReasons, vitestArgs }));
  } else if (vitestArgs.length > 0) {
    const guard = fileURLToPath(new URL("../test/support/deny-network.ts", import.meta.url));
    for (const [entry, ...args] of [
      ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"],
      ["node_modules/typescript/bin/tsc", "--noEmit", "-p", "tsconfig.tooling.json"],
      ["node_modules/vitest/vitest.mjs", ...vitestArgs],
    ] as [string, ...string[]][]) {
      const result = spawnSync(process.execPath, [fileURLToPath(new URL(`../${entry}`, import.meta.url)), ...args], {
        cwd: root, stdio: "inherit", env: { ...process.env,
          ...(entry.includes("vitest") ? { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${guard}`.trim() } : {}) },
      });
      if (result.error) throw result.error;
      if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
    }
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
