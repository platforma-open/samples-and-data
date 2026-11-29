import { describe, expect, test } from "vitest";
import { borderFraction, curve, endOf, pointAt } from "./geometry";

const box = { x: 100, y: 100, width: 160, height: 40 };

describe("geometry", () => {
  test("snaps a point to the nearest side", () => {
    expect(borderFraction(box, { x: 110, y: 120 })).toEqual([0, 0.5]);
    expect(borderFraction(box, { x: 180, y: 139 })).toEqual([0.5, 1]);
    expect(borderFraction(box, { x: 400, y: 0 })).toEqual([1, 0]);
  });

  test("an end follows the box and points outward", () => {
    expect(endOf({ ...box, x: 0 }, [1, 0.5])).toEqual({ x: 160, y: 120, normal: { x: 1, y: 0 } });
    expect(endOf(box, [0.5, 0]).normal).toEqual({ x: 0, y: -1 });
  });

  test("a curve starts and ends at its ends", () => {
    const points = curve(endOf(box, [1, 0.5]), endOf({ ...box, x: 400 }, [0, 0.5]));
    expect(pointAt(points, 0)).toEqual({ x: 260, y: 120 });
    expect(pointAt(points, 1)).toEqual({ x: 400, y: 120 });
  });
});
