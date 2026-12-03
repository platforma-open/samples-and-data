import { describe, expect, test } from "vitest";
import { distinctPairs } from "./details";

const columns = ["Round", "Target", "Donor"];
const fastEnoughMs = 100;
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
      from: { of: "a1", part: "later" as const },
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

  test("compares unconnected nodes with each other, a missing value counting as a value", () => {
    const pairs = distinctPairs({ materials: [] }, ["lib", "a1", "solo"], meta, columns);
    expect(pairs.get("lib")).toEqual([
      { column: "Round", value: "0" },
      { column: "Donor", value: "D1" },
    ]);
    expect(pairs.get("a1")).toEqual([
      { column: "Round", value: "1" },
      { column: "Target", value: "alpha" },
    ]);
  });

  test("walks a lattice of merges through nodes without metadata once per node", () => {
    const depth = 40;
    const level = (at: number) => [`left${at}`, `right${at}`];
    const lattice = {
      materials: [
        ...Array.from({ length: depth }, (_, at) =>
          level(at + 1).map((id) => ({
            id,
            sequenced: false,
            from: { of: level(at), part: "portion" as const },
          })),
        ).flat(),
        { id: "a2", sequenced: true, from: { of: level(depth), part: "portion" as const } },
      ],
    };
    const latticeIds = ["a1", "left0", "right0", ...lattice.materials.map((item) => item.id)];
    const linked = {
      materials: [
        ...lattice.materials,
        ...level(0).map((id) => ({
          id,
          sequenced: false,
          from: { of: "a1", part: "portion" as const },
        })),
      ],
    };
    expect(distinctPairs(linked, latticeIds, meta, columns).get("a2")).toEqual([
      { column: "Round", value: "2" },
    ]);
  });

  test("stays fast for a wide fan and a long chain", () => {
    const metaOf = (keys: string[]) =>
      new Map(keys.map((id, at) => [id, { Round: String(at % 7), Target: `t${at % 13}` }]));
    const fanIds = ["root", ...Array.from({ length: 5000 }, (_, at) => `f${at}`)];
    const fan = {
      materials: fanIds.slice(1).map((id) => ({
        id,
        sequenced: true,
        from: { of: "root", part: "slice" as const },
      })),
    };
    const chainIds = Array.from({ length: 2000 }, (_, at) => `c${at}`);
    const chain = {
      materials: chainIds.slice(1).map((id, at) => ({
        id,
        sequenced: true,
        from: { of: chainIds[at]!, part: "portion" as const },
      })),
    };
    for (const [shape, shapeIds] of [
      [fan, fanIds],
      [chain, chainIds],
    ] as const) {
      const start = performance.now();
      distinctPairs(shape, shapeIds, metaOf(shapeIds), columns);
      expect(performance.now() - start).toBeLessThan(fastEnoughMs);
    }
  });

  test("compares roots of one part with each other", () => {
    const merged = {
      materials: [
        { id: "pool", sequenced: false, from: { of: ["a1", "b1"], part: "portion" as const } },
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
        { id: "a1", sequenced: true, from: { of: "gate", part: "portion" as const } },
        { id: "a2~a1", sequenced: false, from: { of: "a1", part: "remade" as const } },
        { id: "a2~b1", sequenced: false, from: { of: "b1", part: "remade" as const } },
        { id: "a2", sequenced: true, from: { of: ["a2~a1", "a2~b1"], part: "portion" as const } },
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
