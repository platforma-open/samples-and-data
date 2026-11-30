import type { DesignDraft } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import { arrowsOf, defaultEnds } from "./arrows";
import type { EditResult } from "./edit";
import {
  addNode,
  connect,
  disconnect,
  raise,
  remove,
  rename,
  reverse,
  setKind,
  swap,
} from "./edit";
import type { History } from "./history";
import { historyLimit, record, redo, replace, startHistory, undo } from "./history";
import { syncSamples } from "./sync";

const ends = { from: [1, 0.5] as [number, number], to: [0, 0.5] as [number, number] };
const empty: DesignDraft = {
  materials: [],
  layout: [],
  anchors: {},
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
    const linked = drawn(connect(base, { parent: "A", child: "B", kind: "slice" }, ends));
    const next = syncSamples(linked, ["B", "C", "D"]);
    expect(next.layout.map((place) => place.id)).toEqual(["B", "C", "D"]);
    expect(next.layout.at(-1)!.y).toBeGreaterThan(Math.max(...base.layout.map((place) => place.y)));
    expect(next.materials).toEqual([]);
    expect(next.anchors).toEqual({});
  });

  test("keeps an unsequenced node", () => {
    const withNode = addNode(base, { id: "n1", x: 0, y: 0 });
    expect(syncSamples(withNode, ["A"]).materials.map((material) => material.id)).toEqual(["n1"]);
  });
});

describe("edits", () => {
  const chain = drawn(connect(base, { parent: "A", child: "B", kind: "slice" }, ends));

  test("connect stores the arrow and its ends", () => {
    expect(arrowsOf(chain)).toEqual([{ parent: "A", child: "B", kind: "slice" }]);
    expect(chain.anchors["A>B"]).toEqual(ends);
  });

  test("disconnect forgets a sample with no arrow left", () => {
    expect(disconnect(chain, "A", "B")).toEqual({ ...base, anchors: {} });
  });

  test("setKind changes the kind and refuses a merge of slices", () => {
    expect(arrowsOf(drawn(setKind(chain, "B", "round")))[0]!.kind).toBe("round");
    expect(connect(chain, { parent: "C", child: "B", kind: "slice" }, ends)).toEqual({
      refused: "mix",
    });
    const pooled = drawn(
      connect(
        drawn(setKind(chain, "B", "portion")),
        { parent: "C", child: "B", kind: "portion" },
        ends,
      ),
    );
    expect(setKind(pooled, "B", "slice")).toEqual({ refused: "mix" });
    expect(arrowsOf(drawn(setKind(pooled, "B", "remade"))).map((arrow) => arrow.kind)).toEqual([
      "remade",
      "remade",
    ]);
  });

  test("reverse swaps the direction and the ends", () => {
    const back = drawn(reverse(chain, "A", "B"));
    expect(arrowsOf(back)).toEqual([{ parent: "B", child: "A", kind: "slice" }]);
    expect(back.anchors["B>A"]).toEqual({ from: ends.to, to: ends.from });
  });

  test("reverse works on an arrow with no stored ends", () => {
    const bare = { ...chain, anchors: {} };
    const back = drawn(reverse(bare, "A", "B"));
    expect(arrowsOf(back)).toEqual([{ parent: "B", child: "A", kind: "slice" }]);
    expect(back.anchors["B>A"]).toEqual({ from: defaultEnds.to, to: defaultEnds.from });
  });

  test("no-op edits return the same draft", () => {
    const named = rename(addNode(chain, { id: "n1", x: 0, y: 0 }), "n1", "pool");
    expect(rename(named, "n1", " pool ")).toBe(named);
    expect(rename(chain, "A", "")).toBe(chain);
    expect(drawn(setKind(chain, "B", "slice"))).toBe(chain);
    expect(remove(chain, new Set(["C"]))).toBe(chain);
  });

  test("remove deletes an unsequenced node and only the arrows of a sample", () => {
    const withNode = drawn(
      connect(
        addNode(chain, { id: "n1", x: 5, y: 5 }),
        { parent: "n1", child: "A", kind: "portion" },
        ends,
      ),
    );
    const cleared = remove(withNode, new Set(["n1", "B"]));
    expect(cleared.materials).toEqual([]);
    expect(cleared.layout.map((place) => place.id)).toEqual(["A", "B", "C"]);
    expect(cleared.anchors).toEqual({});
  });

  test("swap exchanges arrows and places", () => {
    const withNode = addNode(chain, { id: "n1", x: 900, y: 900 });
    const swapped = swap(withNode, "A", "n1");
    expect(arrowsOf(swapped)).toEqual([{ parent: "n1", child: "B", kind: "slice" }]);
    expect(swapped.layout.find((place) => place.id === "n1")).toMatchObject({ x: 0, y: 0 });
    expect(swapped.anchors).toEqual({ "n1>B": ends });
  });

  test("rename trims and an empty name clears", () => {
    const named = rename(addNode(base, { id: "n1", x: 0, y: 0 }), "n1", "  day 5 ");
    expect(named.materials[0]!.name).toBe("day 5");
    expect(rename(named, "n1", " ").materials[0]!.name).toBeUndefined();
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
      drawn(connect(base, { parent: "A", child: "B", kind: "slice" }, ends)),
    );
    const raised = replace(moved, raise(moved.present, new Set(["A"])));
    expect(raised.past).toHaveLength(1);
    expect(raised.present.layout.at(-1)!.id).toBe("A");
    expect(undo(raised).present).toBe(base);
  });

  test("a step back is synced to the samples in scope", () => {
    const linked = drawn(connect(base, { parent: "A", child: "C", kind: "slice" }, ends));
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
