import type {
  DesignDraft,
  DesignSource,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { deriveDesign } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import type { Arrow, ArrowKind } from "./arrows";
import { arrowKinds, arrowsOf, kindTargets, parentsOf } from "./arrows";
import type { EditResult } from "./edit";
import {
  addNode,
  connect,
  connectAll,
  disconnect,
  insertNode,
  raise,
  reattach,
  remove,
  removeArrows,
  rename,
  reverse,
  setKind,
  setKinds,
  swap,
} from "./edit";
import type { History } from "./history";
import { historyLimit, record, redo, replace, startHistory, undo } from "./history";
import { syncSamples } from "./sync";

const empty: DesignDraft = {
  materials: [],
  layout: [],
  pieceOrder: {},
  partOrder: [],
};
const drawn = (result: EditResult) => {
  if (!("draft" in result)) throw new Error(`refused: ${result.refused}`);
  return result.draft;
};
const base = syncSamples(empty, ["A", "B", "C"]);

describe("syncSamples", () => {
  test("places every sample on a grid in table order", () => {
    expect(base.layout.map((place) => place.id)).toEqual(["A", "B", "C"]);
    expect(new Set(base.layout.map((place) => `${place.x},${place.y}`)).size).toBe(3);
  });

  test("places a new sample below the drawing and drops a removed one with its arrows", () => {
    const linked = drawn(connect(base, { parent: "A", child: "B", kind: "slice" }));
    const next = syncSamples(linked, ["B", "C", "D"]);
    expect(next.layout.map((place) => place.id)).toEqual(["B", "C", "D"]);
    expect(next.layout.at(-1)!.y).toBeGreaterThan(Math.max(...base.layout.map((place) => place.y)));
    expect(next.materials).toEqual([]);
  });

  test("lines a new sample up with the drawing's left edge", () => {
    const moved = { ...base, layout: base.layout.map((place) => ({ ...place, x: place.x + 500 })) };
    expect(syncSamples(moved, ["A", "B", "C", "D"]).layout.at(-1)!.x).toBe(500);
  });

  test("keeps an unsequenced node", () => {
    const withNode = addNode(base, { id: "n1", x: 0, y: 0 });
    expect(syncSamples(withNode, ["A"]).materials.map((material) => material.id)).toEqual(["n1"]);
  });
});

describe("edits", () => {
  const chain = drawn(connect(base, { parent: "A", child: "B", kind: "slice" }));

  test("connect stores the arrow", () => {
    expect(arrowsOf(chain)).toEqual([{ parent: "A", child: "B", kind: "slice" }]);
  });

  test("disconnect forgets a sample with no arrow left", () => {
    expect(disconnect(chain, "A", "B")).toEqual(base);
  });

  test("setKind changes the kind and refuses a merge of anything but portions", () => {
    expect(arrowsOf(drawn(setKind(chain, "B", "later")))[0]!.kind).toBe("later");
    expect(connect(chain, { parent: "C", child: "B", kind: "slice" })).toEqual({
      refused: "mix",
    });
    const pooled = drawn(
      connect(drawn(setKind(chain, "B", "portion")), { parent: "C", child: "B", kind: "portion" }),
    );
    expect(parentsOf(pooled, "B")).toEqual(["A", "C"]);
    expect(setKind(pooled, "B", "slice")).toEqual({ refused: "mix" });
    expect(setKind(pooled, "B", "later")).toEqual({ refused: "mix" });
    expect(setKind(pooled, "B", "remade")).toEqual({ refused: "mix" });
  });

  test("connectAll draws the allowed arrows as one draft and lists the refused ones", () => {
    const many = syncSamples(empty, ["A", "B", "C", "D"]);
    const fanned = connectAll(many, [
      { parent: "A", child: "B", kind: "slice" },
      { parent: "A", child: "C", kind: "slice" },
      { parent: "A", child: "D", kind: "slice" },
    ]);
    expect(fanned.refused).toEqual([undefined, undefined, undefined]);
    expect(arrowsOf(fanned.draft).map((arrow) => arrow.child)).toEqual(["B", "C", "D"]);

    const merged = connectAll(fanned.draft, [
      { parent: "B", child: "D", kind: "slice" },
      { parent: "D", child: "A", kind: "slice" },
    ]);
    expect(merged.refused).toEqual(["mix", "cycle"]);
    expect(merged.draft).toBe(fanned.draft);

    const pooled = connectAll(many, [
      { parent: "A", child: "D", kind: "portion" },
      { parent: "B", child: "D", kind: "portion" },
      { parent: "D", child: "D", kind: "portion" },
    ]);
    expect(pooled.refused).toEqual([undefined, undefined, "self"]);
    expect(parentsOf(pooled.draft, "D")).toEqual(["A", "B"]);
  });

  test("setKinds changes the allowed arrows as one draft and keeps the refused ones", () => {
    const many = syncSamples(empty, ["A", "B", "C", "D"]);
    const mixed = connectAll(many, [
      { parent: "A", child: "B", kind: "slice" },
      { parent: "A", child: "C", kind: "portion" },
      { parent: "B", child: "C", kind: "portion" },
      { parent: "B", child: "D", kind: "remade" },
    ]).draft;

    const later = setKinds(mixed, ["B", "C", "D"], "later");
    expect(later.refused).toEqual([undefined, "mix", undefined]);
    const kinds = (draft: DesignDraft) =>
      Object.fromEntries(
        arrowsOf(draft).map((arrow) => [`${arrow.parent}>${arrow.child}`, arrow.kind]),
      );
    expect(kinds(later.draft)).toEqual({
      "A>B": "later",
      "A>C": "portion",
      "B>C": "portion",
      "B>D": "later",
    });

    const aliquot = setKinds(mixed, ["B", "C"], "portion");
    expect(aliquot.refused).toEqual([undefined, undefined]);
    expect(kinds(aliquot.draft)).toEqual({
      "A>B": "portion",
      "A>C": "portion",
      "B>C": "portion",
      "B>D": "remade",
    });

    expect(setKinds(mixed, ["C"], "slice")).toEqual({ draft: mixed, refused: ["mix"] });
  });

  test("a tool pick changes selected arrows only without a selected node, and still refuses a non-Aliquot merge", () => {
    const many = syncSamples(empty, ["A", "B", "C"]);
    const merged = connectAll(many, [
      { parent: "A", child: "C", kind: "portion" },
      { parent: "B", child: "C", kind: "portion" },
    ]).draft;
    const selected = arrowsOf(merged);

    expect(kindTargets(["A"], selected)).toEqual([]);
    const targets = kindTargets([], selected);
    expect(targets).toEqual(["C"]);
    expect(setKinds(merged, targets, "later")).toEqual({ draft: merged, refused: ["mix"] });
  });

  test("reverse swaps the direction and keeps the kind", () => {
    expect(arrowsOf(drawn(reverse(chain, "A", "B")))).toEqual([
      { parent: "B", child: "A", kind: "slice" },
    ]);
  });

  test("reattach moves either end and keeps the kind", () => {
    expect(arrowsOf(drawn(reattach(chain, { parent: "A", child: "B" }, "child", "C")))).toEqual([
      { parent: "A", child: "C", kind: "slice" },
    ]);
    expect(arrowsOf(drawn(reattach(chain, { parent: "A", child: "B" }, "parent", "C")))).toEqual([
      { parent: "C", child: "B", kind: "slice" },
    ]);
    expect(reattach(chain, { parent: "A", child: "B" }, "child", "B")).toEqual({ draft: chain });
  });

  test("reattach follows the drawing rules", () => {
    const line = drawn(connect(chain, { parent: "B", child: "C", kind: "slice" }));
    expect(reattach(line, { parent: "A", child: "B" }, "parent", "C")).toEqual({
      refused: "cycle",
    });
    const timed = drawn(connect(base, { parent: "A", child: "C", kind: "later" }));
    const both = drawn(connect(timed, { parent: "A", child: "B", kind: "slice" }));
    expect(reattach(both, { parent: "A", child: "B" }, "child", "C")).toEqual({
      refused: "exists",
    });
    const fromB = drawn(connect(chain, { parent: "C", child: "A", kind: "later" }));
    expect(reattach(fromB, { parent: "A", child: "B" }, "child", "A")).toEqual({
      refused: "self",
    });
    const pooled = drawn(connect(base, { parent: "B", child: "C", kind: "portion" }));
    const withSlice = drawn(
      connect(addNode(pooled, { id: "n1", x: 0, y: 0 }), {
        parent: "n1",
        child: "A",
        kind: "slice",
      }),
    );
    expect(reattach(withSlice, { parent: "n1", child: "A" }, "child", "C")).toEqual({
      refused: "mix",
    });
    const sliced = drawn(connect(base, { parent: "B", child: "C", kind: "slice" }));
    const second = drawn(
      connect(addNode(sliced, { id: "n1", x: 0, y: 0 }), {
        parent: "n1",
        child: "A",
        kind: "slice",
      }),
    );
    expect(reattach(second, { parent: "n1", child: "A" }, "child", "C")).toEqual({
      refused: "mix",
    });
    const merged = drawn(
      connect(addNode(pooled, { id: "n1", x: 0, y: 0 }), {
        parent: "n1",
        child: "A",
        kind: "portion",
      }),
    );
    expect(arrowsOf(drawn(reattach(merged, { parent: "n1", child: "A" }, "child", "C")))).toEqual([
      { parent: "B", child: "C", kind: "portion" },
      { parent: "n1", child: "C", kind: "portion" },
    ]);
  });

  test("no-op edits return the same draft", () => {
    const named = rename(addNode(chain, { id: "n1", x: 0, y: 0 }), "n1", "pool");
    expect(rename(named, "n1", " pool ")).toBe(named);
    expect(rename(chain, "A", "")).toBe(chain);
    expect(drawn(setKind(chain, "B", "slice"))).toBe(chain);
    expect(remove(chain, new Set(["C"]))).toBe(chain);
    expect(swap(chain, "A", "A")).toBe(chain);
    expect(disconnect(chain, "C", "B")).toBe(chain);
    expect(disconnect(chain, "B", "A")).toBe(chain);
  });

  test("disconnect and reattach take the child out of its old parent's piece order", () => {
    const fan = drawn(connect(chain, { parent: "A", child: "C", kind: "slice" }));
    const ordered = { ...fan, pieceOrder: { A: ["C", "B"] } };
    expect(disconnect(ordered, "A", "B").pieceOrder).toEqual({ A: ["C"] });
    expect(disconnect(disconnect(ordered, "A", "B"), "A", "C").pieceOrder).toEqual({});
    const moved = drawn(reattach(ordered, { parent: "A", child: "B" }, "parent", "C"));
    expect(moved.pieceOrder).toEqual({ A: ["C"] });
  });

  test("remove deletes an unsequenced node with its arrows and keeps a sample", () => {
    const withNode = drawn(
      connect(addNode(chain, { id: "n1", x: 5, y: 5 }), {
        parent: "n1",
        child: "A",
        kind: "portion",
      }),
    );
    const cleared = remove(withNode, new Set(["n1", "B"]));
    expect(arrowsOf(cleared)).toEqual([{ parent: "A", child: "B", kind: "slice" }]);
    expect(cleared.layout.map((place) => place.id)).toEqual(["A", "B", "C"]);
    expect(remove(chain, new Set(["A", "B"]))).toBe(chain);
  });

  test("removeArrows deletes only the given arrows", () => {
    const fan = drawn(connect(chain, { parent: "A", child: "C", kind: "slice" }));
    expect(arrowsOf(removeArrows(fan, [{ parent: "A", child: "B" }]))).toEqual([
      { parent: "A", child: "C", kind: "slice" },
    ]);
  });

  test("swap exchanges arrows and places", () => {
    const withNode = addNode(chain, { id: "n1", x: 900, y: 900 });
    const swapped = swap(withNode, "A", "n1");
    expect(arrowsOf(swapped)).toEqual([{ parent: "n1", child: "B", kind: "slice" }]);
    expect(swapped.layout.find((place) => place.id === "n1")).toMatchObject({ x: 0, y: 0 });
  });

  test("rename trims and an empty name clears", () => {
    const named = rename(addNode(base, { id: "n1", x: 0, y: 0 }), "n1", "  day 5 ");
    expect(named.materials[0]!.name).toBe("day 5");
    expect(rename(named, "n1", " ").materials[0]!.name).toBeUndefined();
  });

  describe("insertNode", () => {
    const place = { id: "n1", x: 10, y: 20 };
    test.each(arrowKinds)("a %s arrow keeps its kind into the node", (kind: ArrowKind) => {
      const line = drawn(connect(base, { parent: "A", child: "B", kind }));
      const split = insertNode(line, { parent: "A", child: "B" }, place);
      expect(arrowsOf(split)).toEqual([
        { parent: "A", child: "n1", kind },
        { parent: "n1", child: "B", kind: "portion" },
      ]);
      expect(split.materials.find((material) => material.id === "n1")).toMatchObject({
        sequenced: false,
      });
      expect(split.layout.at(-1)).toEqual(place);
    });

    test("splits one arrow of a merge, and every arrow stays a portion", () => {
      const one = drawn(connect(base, { parent: "A", child: "C", kind: "portion" }));
      const merged = drawn(connect(one, { parent: "B", child: "C", kind: "portion" }));
      const split = insertNode(merged, { parent: "A", child: "C" }, place);
      expect(parentsOf(split, "C")).toEqual(["n1", "B"]);
      expect(arrowsOf(split)).toEqual([
        { parent: "A", child: "n1", kind: "portion" },
        { parent: "n1", child: "C", kind: "portion" },
        { parent: "B", child: "C", kind: "portion" },
      ]);
    });

    test("the node takes the child's place in the parent's cut", () => {
      const fan = drawn(connect(chain, { parent: "A", child: "C", kind: "slice" }));
      const ordered = { ...fan, pieceOrder: { A: ["C", "B"] } };
      const split = insertNode(ordered, { parent: "A", child: "B" }, place);
      expect(split.pieceOrder).toEqual({ A: ["C", "n1"] });
      expect(insertNode(chain, { parent: "A", child: "B" }, place).pieceOrder).toEqual({});
    });

    test("a missing arrow changes nothing", () => {
      expect(insertNode(chain, { parent: "C", child: "B" }, place)).toBe(chain);
      expect(insertNode(chain, { parent: "B", child: "A" }, place)).toBe(chain);
    });

    const samples = ["A", "B", "C", "D", "S"];
    const source: DesignSource = {
      sampleIds: samples as DesignSource["sampleIds"],
      sampleLabels: Object.fromEntries(samples.map((id) => [id, id])),
      metadata: [],
      datasets: [],
    };
    const published = (draft: DesignDraft) => deriveDesign(draft, source).design;
    const drawAll = (start: DesignDraft, arrows: Arrow[]) =>
      arrows.reduce((draft, arrow) => drawn(connect(draft, arrow)), start);
    const withNode = addNode(syncSamples(empty, samples), { id: "U", x: 0, y: 0 });
    const fanOf = (parent: string, kind: ArrowKind) =>
      drawAll(withNode, [
        ...(parent === "U" ? [{ parent: "S", child: "U", kind: "later" as const }] : []),
        { parent, child: "B", kind },
        { parent, child: "C", kind },
        { parent: "B", child: "D", kind: "later" },
      ]);

    describe.each([
      ["a sample", "A"],
      ["a node", "U"],
    ])("publishes the same design after an insert under %s", (_, parent) => {
      test.each(arrowKinds)("on a %s arrow", (kind) => {
        const fan = fanOf(parent, kind);
        expect(published(insertNode(fan, { parent, child: "B" }, place))).toEqual(published(fan));
      });
    });

    describe("publishes the same design after an insert on one arrow of a merge", () => {
      test.each([
        ["of two samples", []],
        ["of two pieces of one sample", ["A", "B"].map((child) => ({ parent: "S", child }))],
      ])("%s", (_, above) => {
        const merged = drawAll(withNode, [
          ...above.map((arrow) => ({ ...arrow, kind: "slice" as const })),
          { parent: "A", child: "C", kind: "portion" },
          { parent: "B", child: "C", kind: "portion" },
        ]);
        expect(published(insertNode(merged, { parent: "A", child: "C" }, place))).toEqual(
          published(merged),
        );
      });
    });

    test("drops the panel when an aliquot with its own cut gets a node above it", () => {
      const panel = drawAll(withNode, [
        { parent: "S", child: "A", kind: "slice" },
        { parent: "S", child: "B", kind: "slice" },
        { parent: "S", child: "U", kind: "portion" },
        { parent: "U", child: "C", kind: "slice" },
        { parent: "U", child: "D", kind: "slice" },
      ]);
      expect(Object.keys(published(panel).panels)).toEqual(["panel:S"]);
      const split = insertNode(panel, { parent: "S", child: "U" }, place);
      expect(published(split).panels).toEqual({});
    });
  });

  test("raise moves nodes to the top", () => {
    expect(raise(base, new Set(["A"])).layout.map((place) => place.id)).toEqual(["B", "C", "A"]);
  });
});

describe("history", () => {
  test("undo and redo walk the snapshots", () => {
    const history = record(record(startHistory(1), 2), 3);
    expect(undo(undo(history)).present).toBe(1);
    expect(redo(undo(history)).present).toBe(3);
    expect(record(undo(history), 4).future).toEqual([]);
  });

  test("keeps at most the step limit", () => {
    const long = Array.from({ length: historyLimit + 10 }, (_, step) => step).reduce(
      (current, next) => record(current, next + 1),
      startHistory(0),
    );
    expect(long.past).toHaveLength(historyLimit);
  });

  test("a z-order change replaces the present without a step", () => {
    const moved = record(
      startHistory(base),
      drawn(connect(base, { parent: "A", child: "B", kind: "slice" })),
    );
    const raised = replace(moved, raise(moved.present, new Set(["A"])));
    expect(raised.past).toHaveLength(1);
    expect(raised.present.layout.at(-1)!.id).toBe("A");
    expect(undo(raised).present).toBe(base);
  });

  test("a step back is synced to the samples in scope", () => {
    const linked = drawn(connect(base, { parent: "A", child: "C", kind: "slice" }));
    const settle = (current: History<DesignDraft>) =>
      replace(current, syncSamples(current.present, ["A", "B"]));
    const history = settle(record(startHistory(base), linked));
    expect(history.past).toHaveLength(1);
    const back = settle(undo(history));
    expect(back.present.layout.map((place) => place.id)).toEqual(["A", "B"]);
    expect(back.future[0]!.layout.map((place) => place.id)).toEqual(["A", "B"]);
    expect(settle(redo(back)).present.materials).toEqual([]);
  });
});
