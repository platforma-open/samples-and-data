import type { DesignMaterial } from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import { layered } from "./layered";
import { nodeSize } from "./sync";

const sample = (id: string, of?: string | string[]): DesignMaterial => ({
  id,
  sequenced: true,
  ...(of !== undefined && { from: { of, part: "slice" } }),
});

const overlaps = (places: { x: number; y: number }[]) =>
  places.some((place, index) =>
    places
      .slice(index + 1)
      .some(
        (other) =>
          Math.abs(place.x - other.x) < nodeSize.width &&
          Math.abs(place.y - other.y) < nodeSize.height,
      ),
  );

describe("layered", () => {
  test("puts each node one column right of its deepest parent", () => {
    const materials = [
      sample("root"),
      sample("a", "root"),
      sample("b", "a"),
      sample("merge", ["root", "b"]),
    ];
    const places = new Map(
      layered(["merge", "b", "a", "root"], { materials }).map((place) => [place.id, place]),
    );
    const column = (id: string) => places.get(id)!.x;
    expect(column("root")).toBe(0);
    expect(column("a")).toBeGreaterThan(column("root"));
    expect(column("b")).toBeGreaterThan(column("a"));
    expect(column("merge")).toBeGreaterThan(column("b"));
  });

  test("stacks a column without overlap and keeps roots in input order", () => {
    const materials = [
      sample("r1"),
      sample("r2"),
      ...["x", "y", "z"].map((id) => sample(id, "r1")),
      ...["u", "v"].map((id) => sample(id, "r2")),
    ];
    const ids = ["r1", "r2", "x", "y", "z", "u", "v"];
    const places = layered(ids, { materials });
    expect(places.map((place) => place.id)).toEqual(ids);
    expect(overlaps(places)).toBe(false);
    expect(places[0]!.y).toBeLessThan(places[1]!.y);
  });

  test("places nodes with no arrows in one column", () => {
    const places = layered(["a", "b", "c"], { materials: [] });
    expect(new Set(places.map((place) => place.x))).toEqual(new Set([0]));
    expect(overlaps(places)).toBe(false);
  });
});
