import { expect, it } from "vitest";
import { formatBps, isPrizeSplit } from "@/utils/prize-split";

it("accepts splits the contract accepts", () => {
  for (const split of [[10000], [7000, 3000], [3334, 3333, 3333]])
    expect(isPrizeSplit(split), split.join("/")).toBe(true);
});

it("rejects empty, unpaid, rising and incomplete splits", () => {
  for (const split of [
    [],
    [10000, 0],
    [3000, 7000],
    [9999],
    [7000, 3001],
    [NaN],
  ])
    expect(isPrizeSplit(split), split.join("/")).toBe(false);
});

it("shows basis points as a localized percentage", () => {
  expect(formatBps(6000, "en")).toBe("60%");
  expect(formatBps(3333, "vi")).toBe("33,33%");
});
