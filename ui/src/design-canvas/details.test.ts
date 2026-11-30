import { describe, expect, test } from "vitest";
import { distinctPairs } from "./details";

const columns = ["Round", "Target", "Donor"];
const meta = new Map<string, Record<string, string>>([
  ["lib", { Round: "0", Donor: "D1" }],
  ["a1", { Round: "1", Target: "alpha", Donor: "D1" }],
  ["a2", { Round: "2", Target: "alpha", Donor: "D1" }],
  ["b1", { Round: "1", Target: "beta", Donor: "D2" }],
  ["solo", { Round: "5", Donor: "D9" }],
]);
const draft = {
  materials: [
    { id: "a1", sequenced: true, from: { of: "lib", part: "slice" as const } },
    { id: "b1", sequenced: true, from: { of: "lib", part: "slice" as const } },
    {
      id: "a2",
      sequenced: true,
      from: { of: "a1", part: "whole" as const, step: "round" as const },
    },
  ],
};
const ids = ["lib", "a1", "a2", "b1", "solo"];

describe("distinctPairs", () => {
  test("shows at most two values that differ from the parent, in column order", () => {
    const pairs = distinctPairs(draft, ids, meta, columns);
    expect(pairs.get("a2")).toEqual([{ column: "Round", value: "2" }]);
    expect(pairs.get("b1")).toEqual([
      { column: "Round", value: "1" },
      { column: "Target", value: "beta" },
    ]);
  });

  test("gives a node with no parent and no other root in its part nothing", () => {
    const pairs = distinctPairs(draft, ids, meta, columns);
    expect(pairs.get("lib")).toEqual([]);
    expect(pairs.get("solo")).toEqual([]);
  });

  test("compares roots of one part with each other", () => {
    const merged = {
      materials: [
        { id: "pool", sequenced: false, from: { of: ["a1", "b1"], part: "whole" as const } },
      ],
    };
    const pairs = distinctPairs(merged, ["a1", "b1", "pool"], meta, columns);
    expect(pairs.get("a1")).toEqual([
      { column: "Target", value: "alpha" },
      { column: "Donor", value: "D1" },
    ]);
    expect(pairs.get("pool")).toEqual([]);
  });

  test("looks through a parent without metadata, and differs from any parent of a merge", () => {
    const through = {
      materials: [
        { id: "gate", sequenced: false, from: { of: "lib", part: "slice" as const } },
        { id: "a1", sequenced: true, from: { of: "gate", part: "whole" as const } },
        { id: "a2", sequenced: true, from: { of: ["a1", "b1"], part: "remade" as const } },
      ],
    };
    const pairs = distinctPairs(through, ["lib", "gate", "a1", "b1", "a2"], meta, columns);
    expect(pairs.get("a1")).toEqual([
      { column: "Round", value: "1" },
      { column: "Target", value: "alpha" },
    ]);
    expect(pairs.get("a2")).toEqual([
      { column: "Round", value: "2" },
      { column: "Target", value: "alpha" },
    ]);
  });
});
