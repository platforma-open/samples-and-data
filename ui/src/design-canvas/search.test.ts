import { expect, test } from "vitest";
import { search } from "./search";

const samples = [
  { id: "s1", label: "R1 antigen A", meta: { Round: "1", Target: "HER2" } },
  { id: "s2", label: "R2", meta: { Round: "2", Target: "EGFR" } },
];

test("matches labels, metadata values, node names and column names", () => {
  const names = new Map([["n1", "Her2 pool"]]);
  expect(search("her2", samples, names)).toEqual({ nodes: new Set(["s1", "n1"]), columns: [] });
  expect(search("targ", samples, names)).toEqual({ nodes: new Set(), columns: ["Target"] });
  expect(search(" ", samples, names).nodes.size).toBe(0);
});
