import type { DesignMaterial } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import { arrowKinds, arrowsOf, connectRefusal, kindOf, stepOf } from "./arrows";

const draft = (materials: DesignMaterial[]) => ({ materials });
const sample = (id: string, from?: DesignMaterial["from"]): DesignMaterial => ({
  id,
  sequenced: true,
  ...(from !== undefined && { from }),
});

describe("arrow kinds", () => {
  test("round-trip through the stored step", () => {
    expect(arrowKinds.map((kind) => kindOf(stepOf(kind)))).toEqual(arrowKinds);
  });
});

describe("connectRefusal", () => {
  const chain = draft([sample("A"), sample("B", { of: "A", part: "slice" })]);

  test("allows a new arrow", () => {
    expect(connectRefusal(chain, { parent: "B", child: "C", kind: "slice" })).toBeUndefined();
  });

  test("refuses a self arrow, a repeat and a cycle", () => {
    expect(connectRefusal(chain, { parent: "A", child: "A", kind: "slice" })).toBe("self");
    expect(connectRefusal(chain, { parent: "A", child: "B", kind: "slice" })).toBe("exists");
    expect(connectRefusal(chain, { parent: "B", child: "A", kind: "portion" })).toBe("cycle");
  });

  test("refuses a second incoming arrow of another kind", () => {
    expect(connectRefusal(chain, { parent: "C", child: "B", kind: "portion" })).toBe("mix");
    const pooled = draft([sample("A"), sample("C"), sample("M", { of: "A", part: "portion" })]);
    expect(connectRefusal(pooled, { parent: "C", child: "M", kind: "slice" })).toBe("mix");
  });

  test("allows a merge only of portions", () => {
    const pooled = draft([sample("A"), sample("C"), sample("M", { of: "A", part: "portion" })]);
    expect(connectRefusal(pooled, { parent: "C", child: "M", kind: "portion" })).toBeUndefined();
    expect(connectRefusal(chain, { parent: "C", child: "B", kind: "slice" })).toBe("mix");
    const remade = draft([sample("A"), sample("C"), sample("M", { of: "A", part: "remade" })]);
    expect(connectRefusal(remade, { parent: "C", child: "M", kind: "remade" })).toBe("mix");
    const later = draft([sample("A"), sample("M", { of: "A", part: "later" })]);
    expect(connectRefusal(later, { parent: "C", child: "M", kind: "later" })).toBe("mix");
  });

  test("finds a cycle through a merge", () => {
    const merged = draft([
      sample("A"),
      sample("B"),
      sample("M", { of: ["A", "B"], part: "portion" }),
      sample("N", { of: "M", part: "slice" }),
    ]);
    expect(connectRefusal(merged, { parent: "N", child: "B", kind: "slice" })).toBe("cycle");
    expect(arrowsOf(merged)).toHaveLength(3);
  });
});
