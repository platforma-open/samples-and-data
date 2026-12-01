import { describe, expect, test } from "vitest";
import type { Box } from "./geometry";
import { boundsOf, lineupGaps, lineupOf, snap, snapTargets, spread } from "./snap";

const box = (left: number, top: number, width = 100, height = 40): Box => ({
  x: left,
  y: top,
  width,
  height,
});
const targetsOf = (boxes: Box[]) =>
  snapTargets(new Map(boxes.map((each, index) => [`node${index}`, each])), new Set());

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

  test("never snaps to the dragged boxes themselves", () => {
    const placed = new Map([
      ["first", box(500, 500)],
      ["second", box(640, 500)],
      ["still", box(0, 0)],
    ]);
    const targets = snapTargets(placed, new Set(["first", "second"]));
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
