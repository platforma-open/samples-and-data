import { describe, expect, test } from "vitest";
import { arrangeInGrid } from "./arrange";
import type { Box } from "./geometry";
import { arrowRoom } from "./geometry";
import { gridOf } from "./snap";

const box = (left: number, top: number, width = 100, height = 40): Box => ({
  x: left,
  y: top,
  width,
  height,
});
const placed = (boxes: Box[], places: { x: number; y: number }[]) =>
  boxes.map((each, index) => ({ ...each, ...places[index]! }));

const messy = [
  box(10, 5),
  box(160, 15),
  box(330, 0),
  box(0, 100),
  box(175, 90),
  box(300, 110),
  box(20, 220),
  box(150, 230),
];

describe("arrangeInGrid", () => {
  test("aligns a loose grid at the top-left, with the smaller of equally common gaps", () => {
    const places = arrangeInGrid(messy);
    expect(places).toEqual([
      { x: 0, y: 0 },
      { x: 125, y: 0 },
      { x: 250, y: 0 },
      { x: 0, y: 75 },
      { x: 125, y: 75 },
      { x: 250, y: 75 },
      { x: 0, y: 150 },
      { x: 125, y: 150 },
    ]);
    const grid = gridOf(placed(messy, places));
    expect(grid?.x).toHaveLength(3);
    expect(grid?.y).toHaveLength(3);
  });

  test("keeps a hole in a grid", () => {
    const holed = [box(0, 0), box(200, 0), box(400, 0), box(400, 100)];
    expect(arrangeInGrid(holed)).toEqual(holed.map(({ x, y }) => ({ x, y })));
  });

  test("lays overlapping boxes out in their rows, in reading order", () => {
    const pile = [box(0, 0), box(90, 10), box(200, 5), box(10, 100), box(160, 110)];
    expect(gridOf(pile)).toBeUndefined();
    const places = arrangeInGrid(pile);
    expect(places).toEqual([
      { x: 0, y: 0 },
      { x: 110, y: 0 },
      { x: 220, y: 0 },
      { x: 0, y: 90 },
      { x: 110, y: 90 },
    ]);
    expect(gridOf(placed(pile, places))).toBeDefined();
  });

  test("changes nothing the second time", () => {
    for (const boxes of [messy, [box(0, 0), box(90, 10), box(200, 5), box(10, 100)]]) {
      const once = placed(boxes, arrangeInGrid(boxes));
      expect(arrangeInGrid(once)).toEqual(once.map(({ x, y }) => ({ x, y })));
    }
  });

  test("moves a row only along it, with its most common gap", () => {
    const row = [box(0, 0), box(130, 10), box(260, 5), box(420, 0)];
    expect(arrangeInGrid(row)).toEqual([
      { x: 0, y: 0 },
      { x: 130, y: 10 },
      { x: 260, y: 5 },
      { x: 390, y: 0 },
    ]);
  });

  test("leaves room for an arrow when no gap is open", () => {
    expect(arrangeInGrid([box(0, 0), box(50, 10)])).toEqual([
      { x: 0, y: 0 },
      { x: 100 + arrowRoom, y: 0 },
    ]);
  });
});
