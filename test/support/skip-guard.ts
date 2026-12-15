import type { Reporter, TestModule, Vitest } from "vitest/node";

export interface SeenTest { name: string; state: string; mode?: string }

export function skipProblems(tests: SeenTest[], nameFiltered: boolean): string[] {
  if (nameFiltered) return [];
  return tests.flatMap(({ name, state, mode }) => state === "skipped" || state === "pending"
    ? [`${name}: ${mode === "todo" ? "todo" : state === "pending" ? "pending" : "skipped"}`] : []);
}

export default class SkipGuard implements Reporter {
  private nameFiltered = false;

  onInit(vitest: Vitest): void {
    this.nameFiltered = vitest.config.testNamePattern !== undefined;
  }

  onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
    const tests = modules.flatMap((module) => [...module.children.allTests()].map((test) =>
      ({ name: `${module.moduleId}: ${test.fullName}`, state: test.result().state, mode: test.options.mode })));
    const problems = skipProblems(tests, this.nameFiltered);
    if (problems.length === 0) return;
    console.error(`\nSkipped, pending or todo tests are not allowed:\n${problems.map((line) => `  ${line}`).join("\n")}`);
    process.exitCode = 1;
  }
}
