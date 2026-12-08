import { expect, test } from "vitest";
import { retiredGateOffences } from "./support/retired-gate.ts";

test("the retired gate is not described and its config is absent", () => {
  expect(retiredGateOffences(new URL("../", import.meta.url))).toEqual([]);
});
