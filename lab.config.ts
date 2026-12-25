import { defineConfig } from "@playwright/test";
import "./tests/helpers/budgets";
import { runDir } from "./tests/e2e/runEvidence";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "clean-up-memory.spec.ts",
  tsconfig: "./tsconfig.node.json",
  globalSetup: "./tests/e2e/globalSetup.ts",
  outputDir: runDir(),
  workers: 1,
  retries: 0,
  reporter: [["list"]],
});
