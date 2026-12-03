import { describe, expect, test } from "vitest";
import type { Box, LinkEnds, Piece, Point } from "./geometry";
import {
  arrowRoom,
  arrowTouches,
  boxedArrows,
  buttonSpot,
  curve,
  doubleCut,
  facingSides,
  freeArea,
  keepUnmoved,
  linkEnds,
  panelInsets,
  pointAt,
  pointBox,
  revealShift,
  revealView,
  route,
  routeAt,
  sideEnd,
  wavyPoints,
} from "./geometry";

const box = (x: number, y: number): Box => ({ x, y, width: 160, height: 40 });

describe("revealShift", () => {
  const free: Box = { x: 24, y: 24, width: 600, height: 500 };

  test("leaves a box that is already free alone", () => {
    expect(revealShift(box(100, 100), free)).toEqual({ x: 0, y: 0 });
  });

  test("pans a box out from under the right edge just far enough", () => {
    expect(revealShift(box(560, 100), free)).toEqual({ x: -96, y: 0 });
  });

  test("pans a box off the top left back in", () => {
    expect(revealShift(box(0, -30), free)).toEqual({ x: 24, y: 54 });
  });

  test("keeps an axis the box cannot fit on", () => {
    expect(revealShift({ x: 500, y: 600, width: 900, height: 40 }, free)).toEqual({
      x: 0,
      y: -116,
    });
  });
});

describe("revealView", () => {
  const free: Box = { x: 160, y: 130, width: 760, height: 640 };

  test("keeps the view when the box already shows in the free area", () => {
    expect(revealView(box(100, 100), { x: 200, y: 100, zoom: 1 }, free, 0.1)).toEqual({
      x: 200,
      y: 100,
      zoom: 1,
    });
  });

  test("pans a box from under the analyses panel into the free area", () => {
    expect(revealView(box(800, 100), { x: 100, y: 100, zoom: 1 }, free, 0.1)).toEqual({
      x: -40,
      y: 100,
      zoom: 1,
    });
  });

  test("zooms out and centers a group wider than the free area", () => {
    const group: Box = { x: 0, y: 0, width: 1520, height: 200 };
    expect(revealView(group, { x: -400, y: 100, zoom: 2 }, free, 0.1)).toEqual({
      x: 160,
      y: 400,
      zoom: 0.5,
    });
  });

  test("zooms out no further than the least zoom, and then shows the top left", () => {
    const column: Box = { x: 0, y: 0, width: 200, height: 20000 };
    expect(revealView(column, { x: 0, y: 0, zoom: 1 }, free, 0.1)).toEqual({
      x: 530,
      y: 130,
      zoom: 0.1,
    });
  });

  test("keeps the view when nothing of the canvas is free", () => {
    const view = { x: 10, y: 20, zoom: 1 };
    expect(revealView(box(100, 100), view, { ...free, width: -40 }, 0.1)).toBe(view);
  });
});

describe("arrowTouches", () => {
  const ends: LinkEnds = {
    from: { x: 160, y: 20, normal: { x: 1, y: 0 } },
    to: { x: 440, y: 120, normal: { x: -1, y: 0 } },
  };

  test("touches a box across the curve, at either end, or around the head", () => {
    expect(arrowTouches(ends, { x: 280, y: 0, width: 40, height: 200 })).toBe(true);
    expect(arrowTouches(ends, { x: 150, y: 10, width: 20, height: 20 })).toBe(true);
    expect(arrowTouches(ends, { x: 436, y: 116, width: 8, height: 8 })).toBe(true);
  });

  test("misses a box below the arrow, and one above its straight run", () => {
    expect(arrowTouches(ends, { x: 0, y: 200, width: 600, height: 40 })).toBe(false);
    expect(arrowTouches(ends, { x: 300, y: 60, width: 120, height: 50 })).toBe(false);
  });
});

describe("boxedArrows", () => {
  const links = [
    { id: "A>B", source: "A", target: "B" },
    { id: "B>C", source: "B", target: "C" },
  ];
  const placed = new Map<string, LinkEnds>([
    [
      "A>B",
      {
        from: { x: 160, y: 20, normal: { x: 1, y: 0 } },
        to: { x: 440, y: 120, normal: { x: -1, y: 0 } },
      },
    ],
    [
      "B>C",
      {
        from: { x: 600, y: 120, normal: { x: 1, y: 0 } },
        to: { x: 880, y: 20, normal: { x: -1, y: 0 } },
      },
    ],
  ]);
  const overFirst: Box = { x: 280, y: 0, width: 40, height: 200 };

  test("selects the touched arrows when the box holds no node", () => {
    expect(boxedArrows(new Set(), links, placed, overFirst)).toEqual(new Set(["A>B"]));
  });

  test("selects only the arrows between boxed nodes when the box holds a node", () => {
    expect(boxedArrows(new Set(["B"]), links, placed, overFirst)).toEqual(new Set());
    expect(boxedArrows(new Set(["B", "C"]), links, placed, overFirst)).toEqual(new Set(["B>C"]));
  });
});

describe("panelInsets", () => {
  test("counts the open wizard, the tools, the top bar and the open analyses", () => {
    expect(panelInsets({ wizard: 400, tools: 120, topBar: 40, analyses: 320 }, 8)).toEqual({
      left: 528,
      top: 48,
      right: 328,
    });
    expect(panelInsets({ tools: 120, topBar: 40 }, 8)).toEqual({ left: 128, top: 48, right: 0 });
  });

  test("gives nothing while the open wizard is not measured, so a fit waits for it", () => {
    expect(panelInsets({ wizard: 0, tools: 120, topBar: 40 }, 8)).toBeUndefined();
  });
});

describe("freeArea", () => {
  test("leaves out the wizard, the tools and the analyses panel", () => {
    expect(freeArea({ width: 1200, height: 700 }, { left: 452, top: 52, right: 328 }, 24)).toEqual({
      x: 476,
      y: 76,
      width: 372,
      height: 600,
    });
  });

  test("keeps only the margin where nothing covers the canvas", () => {
    expect(freeArea({ width: 800, height: 600 }, { left: 0, top: 0, right: 0 }, 24)).toEqual({
      x: 24,
      y: 24,
      width: 752,
      height: 552,
    });
  });
});

describe("buttonSpot", () => {
  const area = { width: 1000, height: 800 };
  const selection: Box = { x: 300, y: 300, width: 160, height: 140 };

  test("sits above the selection's top-right corner when that is free", () => {
    expect(buttonSpot(selection, [], area, 32, 8)).toEqual({ x: 428, y: 260 });
  });

  test("moves right, then below, then left, away from nodes and the area edge", () => {
    expect(buttonSpot(selection, [box(400, 240)], area, 32, 8)).toEqual({ x: 468, y: 300 });
    expect(buttonSpot(selection, [box(400, 240), box(470, 290)], area, 32, 8)).toEqual({
      x: 428,
      y: 448,
    });
    expect(buttonSpot({ ...selection, y: 0, x: 840 }, [], area, 32, 8)).toEqual({
      x: 840 + 160 - 32,
      y: 148,
    });
    expect(
      buttonSpot(selection, [box(400, 240), box(470, 290), box(400, 445)], area, 32, 8),
    ).toEqual({ x: 260, y: 300 });
  });

  test("stays inside the area when no spot is free", () => {
    expect(buttonSpot({ x: -50, y: -50, width: 1100, height: 900 }, [], area, 32, 8)).toEqual({
      x: 968,
      y: 0,
    });
  });
});

describe("facingSides", () => {
  test("picks the sides across the axis where the boxes lie further apart", () => {
    expect(facingSides(box(0, 0), box(400, 30))).toEqual(["right", "left"]);
    expect(facingSides(box(400, 30), box(0, 0))).toEqual(["left", "right"]);
    expect(facingSides(box(0, 0), box(60, 200))).toEqual(["bottom", "top"]);
    expect(facingSides(box(60, 200), box(0, 0))).toEqual(["top", "bottom"]);
  });

  test("weighs the distance by the box size, so a wide box needs more room across", () => {
    expect(facingSides(box(0, 0), box(200, 100))).toEqual(["bottom", "top"]);
    expect(facingSides(box(0, 0), box(400, 100))).toEqual(["right", "left"]);
  });

  test("joins left and right sides when an arrow has room between the boxes", () => {
    expect(facingSides(box(0, 0), box(160 + arrowRoom, 600))).toEqual(["right", "left"]);
    expect(facingSides(box(0, 600), box(-160 - arrowRoom, 0))).toEqual(["left", "right"]);
    expect(facingSides(box(0, 0), box(160 + arrowRoom - 1, 600))).toEqual(["bottom", "top"]);
  });

  test("works for a pointer with no size", () => {
    expect(facingSides(box(0, 0), pointBox({ x: 500, y: 20 }))).toEqual(["right", "left"]);
  });
});

describe("sideEnd", () => {
  test("puts the end on the side and points outward", () => {
    expect(sideEnd(box(0, 0), "right")).toEqual({ x: 160, y: 20, normal: { x: 1, y: 0 } });
    expect(sideEnd(box(0, 0), "top", 0.25)).toEqual({ x: 40, y: 0, normal: { x: 0, y: -1 } });
  });

  test("a curve starts and ends at its ends", () => {
    const points = curve(sideEnd(box(100, 100), "right"), sideEnd(box(400, 100), "left"));
    expect(pointAt(points, 0)).toEqual({ x: 260, y: 120 });
    expect(pointAt(points, 1)).toEqual({ x: 400, y: 120 });
  });

  test("pulls by half the gap, however steep the curve, so it stays between its ends", () => {
    const xs = (top: number) =>
      curve(sideEnd(box(0, 0), "right"), sideEnd(box(280, top), "left")).map((point) => point.x);
    expect(xs(3000)).toEqual([160, 220, 220, 280]);
    expect(xs(40)).toEqual(xs(3000));
  });
});

describe("route", () => {
  test("keeps one curve across a gap that fits no node", () => {
    const start = sideEnd(box(0, 0), "right");
    const end = sideEnd(box(400, 200), "left");
    expect(route(start, end)).toEqual([curve(start, end)]);
  });

  test("across a wider gap, turns within one arrow room of the start and runs level into the end", () => {
    const start = sideEnd(box(0, 0), "right");
    const end = sideEnd(box(600, 200), "left");
    const [turn, run] = route(start, end);
    expect(turn![3]).toMatchObject({ x: start.x + arrowRoom, y: end.y });
    expect(run!.map((point) => point.y)).toEqual([end.y, end.y, end.y, end.y]);
    expect(routeAt([turn!, run!], 1)).toMatchObject({ x: end.x, y: end.y });
    expect(routeAt([turn!, run!], 0)).toMatchObject({ x: start.x, y: start.y });
  });
});

describe("arrow styles", () => {
  const straight = (length: number): Piece[] => [
    [
      { x: 0, y: 0 },
      { x: length / 3, y: 0 },
      { x: (2 * length) / 3, y: 0 },
      { x: length, y: 0 },
    ],
  ];
  const crossings = (points: Point[]) =>
    points.filter((point, at) => at > 0 && Math.sign(point.y) !== Math.sign(points[at - 1]!.y))
      .length;

  test("a wavy line starts and ends on the arrow and stays within its amplitude", () => {
    const points = wavyPoints(straight(140));
    expect(points[0]).toMatchObject({ x: 0, y: 0 });
    expect(points.at(-1)!.x).toBeCloseTo(140);
    expect(points.at(-1)!.y).toBeCloseTo(0);
    expect(Math.max(...points.map((point) => Math.abs(point.y)))).toBeCloseTo(2.6, 1);
  });

  test("a wavy line is straight near its ends", () => {
    const points = wavyPoints(straight(140));
    const nearEnds = points.filter((point) => point.x < 5 || point.x > 135);
    expect(Math.max(...nearEnds.map((point) => Math.abs(point.y)))).toBeLessThan(0.5);
  });

  test("a wavy line has one wave per 14 px, and at least three on a short arrow", () => {
    expect(crossings(wavyPoints(straight(140)))).toBe(2 * 10 + 1);
    expect(crossings(wavyPoints(straight(20)))).toBe(2 * 3 + 1);
  });

  test("a double cut puts two leaning strokes across the middle", () => {
    const [first, second] = doubleCut(straight(90));
    expect(first![0].x).toBeCloseTo(41.5);
    expect(first![0].y).toBeCloseTo(5);
    expect(first![1].x).toBeCloseTo(43.5);
    expect(first![1].y).toBeCloseTo(-5);
    expect(second![0].x - first![0].x).toBeCloseTo(5);
  });
});

describe("linkEnds", () => {
  const boxes = new Map([
    ["P", box(0, 100)],
    ["A", box(440, 0)],
    ["B", box(440, 200)],
    ["C", box(0, 400)],
  ]);

  test("spreads links that share a side, in the order of the boxes they lead to", () => {
    const ends = linkEnds(boxes, [
      { id: "P>B", source: "P", target: "B" },
      { id: "P>A", source: "P", target: "A" },
    ]);
    expect(ends.get("P>A")!.from.x).toBe(160);
    expect(ends.get("P>A")!.from.y).toBeCloseTo(100 + 40 / 3);
    expect(ends.get("P>B")!.from.y).toBeCloseTo(100 + (2 * 40) / 3);
    expect(ends.get("P>A")!.to).toMatchObject({ x: 440, y: 20, normal: { x: -1, y: 0 } });
  });

  test("keeps a link alone on its side in the middle", () => {
    const ends = linkEnds(boxes, [
      { id: "P>A", source: "P", target: "A" },
      { id: "P>C", source: "P", target: "C" },
    ]);
    expect(ends.get("P>A")!.from).toMatchObject({ x: 160, y: 120 });
    expect(ends.get("P>C")!.from).toMatchObject({ x: 80, y: 140, normal: { x: 0, y: 1 } });
    expect(ends.get("P>C")!.to).toMatchObject({ x: 80, y: 400 });
  });

  test("follows a moved box", () => {
    const moved = new Map([...boxes, ["A", box(0, -300)]]);
    const ends = linkEnds(moved, [{ id: "P>A", source: "P", target: "A" }]);
    expect(ends.get("P>A")).toMatchObject({ from: { x: 80, y: 100 }, to: { x: 80, y: -260 } });
  });

  test("skips a link whose box is not measured yet", () => {
    expect(linkEnds(boxes, [{ id: "P>X", source: "P", target: "X" }]).size).toBe(0);
  });

  test("keeps the ends of links that did not move, so their arrows are not drawn again", () => {
    const links = [
      { id: "P>A", source: "P", target: "A" },
      { id: "P>C", source: "P", target: "C" },
    ];
    const before = linkEnds(boxes, links);
    const after = keepUnmoved(before, linkEnds(new Map([...boxes, ["A", box(440, 40)]]), links));
    expect(after.get("P>C")).toBe(before.get("P>C"));
    expect(after.get("P>A")).not.toBe(before.get("P>A"));
    expect(after.get("P>A")!.to.y).toBe(60);
  });
});
