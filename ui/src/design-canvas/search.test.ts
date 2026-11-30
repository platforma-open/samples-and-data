import { expect, test } from "vitest";
import { search, splitAtMatch } from "./search";

const samples = [
  { id: "s1", label: "R1 antigen A", meta: { Round: "1", Target: "HER2" } },
  { id: "s2", label: "R2", meta: { Round: "2", Target: "EGFR" } },
];

test("matches labels, metadata values, node names and column names", () => {
  const names = new Map([["n1", "Her2 pool"]]);
  expect(search("her2", samples, names)).toEqual({
    nodes: new Map([
      ["s1", [{ column: "Target", value: "HER2" }]],
      ["n1", []],
    ]),
    columns: [],
  });
  expect(search("targ", samples, names)).toEqual({ nodes: new Map(), columns: ["Target"] });
  expect(search(" ", samples, names).nodes.size).toBe(0);
});

test("names the values that match, and none for a label match", () => {
  const { nodes } = search("r2", samples, new Map());
  expect(nodes.get("s1")).toEqual([{ column: "Target", value: "HER2" }]);
  expect(nodes.get("s2")).toEqual([]);
});

test("splits text around the first match, ignoring case", () => {
  expect(splitAtMatch("Anti-HER2", " her2 ")).toEqual(["Anti-", "HER2", ""]);
  expect(splitAtMatch("EGFR", "her2")).toEqual(["EGFR", "", ""]);
  expect(splitAtMatch("İstanbul", "STANBUL")).toEqual(["İ", "stanbul", ""]);
  expect(splitAtMatch("a.b (c)", ".b (")).toEqual(["a", ".b (", "c)"]);
});

test("keeps the matching values of a sample whose id is also a named node", () => {
  const { nodes } = search("her2", samples, new Map([["s1", "Her2 pool"]]));
  expect(nodes.get("s1")).toEqual([{ column: "Target", value: "HER2" }]);
});
