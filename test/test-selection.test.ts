import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";

function withSyntheticRepo(
  setup: (directory: string, git: (...args: string[]) => void) => void,
  args: string[],
) {
  const directory = mkdtempSync(join(tmpdir(), "checkpoint-axi-selection-"));
  const git = (...gitArgs: string[]) => {
    const result = spawnSync("git", gitArgs, { cwd: directory, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  };
  try {
    mkdirSync(join(directory, "scripts"), { recursive: true });
    mkdirSync(join(directory, "test"), { recursive: true });
    cpSync(new URL("../scripts/test-changes.ts", import.meta.url), join(directory, "scripts/test-changes.ts"));
    for (const name of ["packaged-cli", "profiles", "network-guard", "identifiers"]) {
      writeFileSync(join(directory, `test/${name}.test.ts`), "");
    }
    git("init", "--quiet");
    git("add", ".");
    git("-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.test", "commit", "--quiet", "-m", "baseline");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    setup(directory, git);
    const plan = spawnSync(process.execPath, [join(directory, "scripts/test-changes.ts"), ...args, "--plan"], { encoding: "utf8" });
    expect(plan.status, plan.stderr).toBe(0);
    const lines = plan.stdout.trim().split("\n");
    return {
      banner: lines[0] ?? "",
      data: JSON.parse(lines.at(-1)!) as {
        mode: string;
        changed: string[];
        baseline: string[];
        fallbackReasons: string[];
        vitestArgs: string[];
      },
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function writeRelative(directory: string, path: string, content?: string) {
  mkdirSync(dirname(join(directory, path)), { recursive: true });
  const body = content ?? (path.endsWith(".json") ? '{"type":"module"}\n' : "synthetic change\n");
  writeFileSync(join(directory, path), body);
}

test.each([["README.md", "affected-only"], ["scripts/change.ts", "full-suite"]])("selector includes safety baseline for %s", (changed, mode) => {
  const { data } = withSyntheticRepo((directory) => {
    writeRelative(directory, changed);
  }, []);
  expect(data.mode).toBe(mode);
  expect(data.baseline).toEqual(["test/packaged-cli.test.ts", "test/profiles.test.ts", "test/network-guard.test.ts", "test/identifiers.test.ts"]);
  expect(data.changed).toContain(changed);
});

test("selective mode skips tests when no files changed against origin/main", () => {
  const { banner, data } = withSyntheticRepo(() => {}, ["--selective"]);
  expect(data.mode).toBe("no-changes");
  expect(data.vitestArgs).toEqual([]);
  expect(banner).toContain("no-changes");
});

test.each([
  "README.md",
  "AGENTS.md",
  "CONTRIBUTING.md",
  "docs/configuration.md",
  "skills/checkpoint-axi/SKILL.md",
])("selective mode skips tests for docs-only change: %s", (changed) => {
  const { banner, data } = withSyntheticRepo((directory) => {
    writeRelative(directory, changed);
  }, ["--selective"]);
  expect(data.mode).toBe("docs-only");
  expect(data.vitestArgs).toEqual([]);
  expect(data.baseline).toEqual([]);
  expect(banner).toContain("docs-only");
});

test.each([
  [["src/downloads.ts"], ["src/downloads.ts"]],
  [["src/doctor.ts"], ["src/doctor.ts"]],
  [["test/downloads.test.ts"], ["test/downloads.test.ts"]],
  [["README.md", "src/downloads.ts"], ["src/downloads.ts"]],
])("selective mode runs vitest related for leaf changes %j", (files, expectedTargets) => {
  const { data } = withSyntheticRepo((directory) => {
    for (const file of files) writeRelative(directory, file);
  }, ["--selective"]);
  expect(data.mode).toBe("affected-only");
  expect(data.baseline).toEqual([]);
  expect(data.vitestArgs).toEqual(["related", "--run", ...expectedTargets]);
});

test.each([
  "package.json",
  "pnpm-lock.yaml",
  ".no-mistakes.yaml",
  "axi-credential.schema.json",
  "tsconfig.json",
  "tsconfig.tooling.json",
  "vitest.config.ts",
  "bin/checkpoint-axi.js",
  "scripts/generate-docs.ts",
  "inventory/capabilities.json",
  "test/support/fake-gateway.ts",
  "test/fixtures/email-page.json",
  "test/fixtures/README.md",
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
  ".gitignore",
])("selective mode falls back to full suite for shared or infrastructure file: %s", (changed) => {
  const { data } = withSyntheticRepo((directory) => {
    writeRelative(directory, changed);
  }, ["--selective"]);
  expect(data.mode).toBe("full-suite");
  expect(data.vitestArgs).toEqual(["run"]);
  expect(data.fallbackReasons).toContain(changed);
});

test("selective mode falls back to full suite when a tracked file is deleted", () => {
  const { data } = withSyntheticRepo((directory, git) => {
    writeRelative(directory, "src/downloads.ts", "export {};\n");
    git("add", "src/downloads.ts");
    git("-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.test", "commit", "--quiet", "-m", "add leaf");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    rmSync(join(directory, "src/downloads.ts"));
  }, ["--selective"]);
  expect(data.mode).toBe("full-suite");
  expect(data.vitestArgs).toEqual(["run"]);
  expect(data.fallbackReasons).toContain("src/downloads.ts");
});

test("selective mode falls back to full suite when a tracked source file is renamed into docs", () => {
  const { data } = withSyntheticRepo((directory, git) => {
    writeRelative(directory, "src/transport.ts", "export const transportSentinel = 1;\n");
    git("add", "src/transport.ts");
    git("-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.test", "commit", "--quiet", "-m", "add shared");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    mkdirSync(join(directory, "docs"), { recursive: true });
    git("mv", "src/transport.ts", "docs/transport.md");
    git("-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.test", "commit", "--quiet", "-m", "rename to docs");
  }, ["--selective"]);
  expect(data.mode).toBe("full-suite");
  expect(data.vitestArgs).toEqual(["run"]);
  expect(data.changed).toContain("src/transport.ts");
  expect(data.fallbackReasons).toContain("src/transport.ts");
});

test("full mode always selects the full suite", () => {
  const { data } = withSyntheticRepo((directory) => {
    writeRelative(directory, "README.md");
  }, ["--full"]);
  expect(data.mode).toBe("full-suite");
  expect(data.vitestArgs).toEqual(["run"]);
});
