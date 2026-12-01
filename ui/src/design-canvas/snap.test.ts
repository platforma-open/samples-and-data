import { describe, expect, test } from "vitest";
import type { Box } from "./geometry";
import { boundsOf, lineupGaps, lineupOf, snap, snapTargets, spread } from "./snap";

const box = (left: number, top: number, width = 100, height = 40): Box => ({
  x: left,
  y: top,
  width,
  height,
});
const everywhere = box(-1e6, -1e6, 2e6, 2e6);
const placedOf = (boxes: Box[]) => new Map(boxes.map((each, index) => [`node${index}`, each]));
const targetsOf = (boxes: Box[]) => snapTargets(placedOf(boxes), new Set(), everywhere);

describe("snapTargets", () => {
  test("keeps only the boxes inside the given area", () => {
    const targets = snapTargets(
      placedOf([box(0, 0), box(500, 0), box(0, 500)]),
      new Set(),
      box(-50, -50, 600, 100),
    );
    expect(targets.boxes).toEqual([box(0, 0), box(500, 0)]);
  });

  test("pairs each box with its nearest neighbor after it in the same row or column", () => {
    let seed = 7;
    const random = (range: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % range;
    };
    const boxes = Array.from({ length: 300 }, () => box(random(3000), random(3000), 160, 48));
    const { pairs } = targetsOf(boxes);
    for (const axis of ["x", "y"] as const) {
      const size = axis === "x" ? "width" : "height";
      const other = axis === "x" ? "y" : "x";
      const otherSize = axis === "x" ? "height" : "width";
      const expected = boxes
        .map((each) => {
          const after = boxes.filter(
            (next) =>
              next[axis] >= each[axis] + each[size] &&
              next[other] < each[other] + each[otherSize] &&
              each[other] < next[other] + next[otherSize],
          );
          if (after.length === 0) {
            return undefined;
          }
          return Math.min(...after.map((next) => next[axis])) - each[axis] - each[size];
        })
        .filter((gap) => gap !== undefined && gap >= 0.5);
      expect(
        pairs[axis].map(([first, second]) => second[axis] - first[axis] - first[size]),
      ).toEqual(expected);
    }
  });

  test("skips neighbors that touch", () => {
    expect(targetsOf([box(0, 0), box(100, 0)]).pairs.x).toEqual([]);
  });
});

describe("snap", () => {
  test("snaps a left edge to a left edge and draws the guide across both boxes", () => {
    const result = snap(targetsOf([box(0, 0)]), box(4, 200), 6);
    expect(result.shift).toEqual({ x: -4, y: 0 });
    expect(result.guides).toContainEqual({ axis: "x", at: 0, from: 0, to: 240 });
  });

  test("snaps centers, and right edges to left edges", () => {
    expect(snap(targetsOf([box(0, 0)]), box(3, 200, 94), 6).shift.x).toBe(0);
    expect(snap(targetsOf([box(0, 0, 100)]), box(47, 200, 10), 6).shift.x).toBe(-2);
    expect(snap(targetsOf([box(0, 0)]), box(198, 3), 6).shift).toEqual({ x: 0, y: -3 });
  });

  test("picks the nearest of several snaps", () => {
    const targets = targetsOf([box(0, 0), box(5, 300)]);
    expect(snap(targets, box(4, 150), 6).shift.x).toBe(1);
  });

  test("leaves a box outside the threshold in place, with nothing drawn", () => {
    const result = snap(targetsOf([box(0, 0)]), box(7, 200), 6);
    expect(result).toEqual({ shift: { x: 0, y: 0 }, guides: [], gaps: [] });
  });

  test("snaps to a gap that neighbors in the same row already use", () => {
    const targets = targetsOf([box(0, 300), box(140, 300), box(0, 0)]);
    const result = snap(targets, box(283, 310), 6);
    expect(result.shift.x).toBe(-3);
    expect(result.gaps.filter((gap) => gap.axis === "x")).toEqual([
      { axis: "x", from: 240, to: 280, at: 325 },
      { axis: "x", from: 100, to: 140, at: 320 },
    ]);
  });

  test("ignores gaps of rows the box does not stand in", () => {
    const targets = targetsOf([box(0, 0), box(140, 0), box(500, 300)]);
    expect(snap(targets, box(643, 300), 6).shift.x).toBe(0);
  });

  test("centers a box between two neighbors", () => {
    const targets = targetsOf([box(0, 0), box(300, 0)]);
    const result = snap(targets, box(147, 0), 6);
    expect(result.shift.x).toBe(3);
    expect(result.gaps.map((gap) => [gap.from, gap.to])).toEqual([
      [100, 150],
      [250, 300],
    ]);
  });

  test("draws no gap mark for a box flush with its neighbor", () => {
    const result = snap(targetsOf([box(0, 0), box(100, 0)]), box(202, 0), 6);
    expect(result.shift.x).toBe(-2);
    expect(result.gaps).toEqual([]);
  });

  test("ignores the gaps of a box the dragged box covers", () => {
    const targets = targetsOf([box(0, 0), box(140, 0), box(280, 0)]);
    const result = snap(targets, box(143, 0), 6);
    expect(result.gaps.map((gap) => [gap.from, gap.to])).toEqual([
      [100, 140],
      [240, 280],
    ]);
  });

  test("does not snap to an equal gap that the snap on the other axis leaves unmarked", () => {
    const targets = targetsOf([box(0, 300), box(140, 300)]);
    const result = snap(targets, box(283, 337), 6);
    expect(result.shift).toEqual({ x: 0, y: 3 });
    expect(result.gaps).toEqual([]);
  });

  test("never snaps to the dragged boxes themselves", () => {
    const placed = new Map([
      ["first", box(500, 500)],
      ["second", box(640, 500)],
      ["still", box(0, 0)],
    ]);
    const targets = snapTargets(placed, new Set(["first", "second"]), everywhere);
    const dragged = [box(503, 502), box(643, 502)];
    expect(snap(targets, boundsOf(dragged), 6).shift).toEqual({ x: 0, y: 0 });
  });
});

describe("lineupOf", () => {
  test("finds a row in order along x", () => {
    expect(lineupOf([box(300, 10), box(0, 0), box(150, 20)])).toEqual({
      axis: "x",
      order: [1, 2, 0],
    });
  });

  test("finds a column", () => {
    expect(lineupOf([box(0, 100), box(20, 0)])).toEqual({ axis: "y", order: [1, 0] });
  });

  test("finds a staircase, each box overlapping the next across the row", () => {
    expect(lineupOf([box(0, 0), box(150, 30), box(300, 60)])).toEqual({
      axis: "x",
      order: [0, 1, 2],
    });
  });

  test("finds none for one box, overlapping boxes or a diagonal", () => {
    expect(lineupOf([box(0, 0)])).toBeUndefined();
    expect(lineupOf([box(0, 0), box(50, 20)])).toBeUndefined();
    expect(lineupOf([box(0, 0), box(200, 200)])).toBeUndefined();
  });
});

describe("spread", () => {
  test("sets every gap of a row and keeps the first box", () => {
    const boxes = [box(400, 5), box(0, 0), box(150, 10, 60)];
    const lineup = lineupOf(boxes)!;
    expect(lineupGaps(boxes, lineup).map((gap) => gap.to - gap.from)).toEqual([50, 190]);
    expect(lineupGaps(boxes, lineup).map((gap) => gap.overlapEnd)).toEqual([40, 45]);
    expect(spread(boxes, lineup, 20)).toEqual([
      { x: 200, y: 5 },
      { x: 0, y: 0 },
      { x: 120, y: 10 },
    ]);
  });

  test("sets every gap of a column", () => {
    const boxes = [box(0, 0), box(10, 100)];
    expect(spread(boxes, lineupOf(boxes)!, 8)).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 48 },
    ]);
  });
});
