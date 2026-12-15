import { defineConfig } from "vitest/config";
import SkipGuard from "./test/support/skip-guard.ts";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    setupFiles: ["test/support/deny-network.ts"],
    allowOnly: false,
    reporters: ["default", new SkipGuard()],
  },
});
