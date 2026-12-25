import { appendFileSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("fails only in round 3", () => {
  const kept = "/tmp/round-proof-runs";
  appendFileSync(kept, "x");
  expect(readFileSync(kept, "utf8").length).not.toBe(3);
});
