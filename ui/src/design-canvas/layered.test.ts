import type {
  DesignDraft,
  DesignMaterial,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { describe, expect, test } from "vitest";
import { suggestedAnswers, wizardDraft } from "../design-wizard/draft";
import studies from "../design-wizard/synthetic-studies.json";
import type { Table } from "../design-wizard/table";
import { arrowsOf } from "./arrows";
import type { Box, Point } from "./geometry";
import { curve, linkEnds, pointAt } from "./geometry";
import { layered } from "./layered";
import { nodeSize, syncSamples } from "./sync";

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

const samplesAlong = 100;

function drawn(draft: Pick<DesignDraft, "materials" | "layout">) {
  const boxes = new Map(
    draft.layout.map((place): [string, Box] => [place.id, { ...place, ...nodeSize }]),
  );
  const links = arrowsOf(draft).map((arrow) => ({
    id: `${arrow.parent}>${arrow.child}`,
    source: arrow.parent,
    target: arrow.child,
  }));
  const ends = linkEnds(boxes, links);
  const along = (id: string) => {
    const { from, to } = ends.get(id)!;
    return Array.from({ length: samplesAlong + 1 }, (_, index) =>
      pointAt(curve(from, to), index / samplesAlong),
    );
  };
  return { boxes, links, along };
}

const turn = (from: Point, to: Point, point: Point) =>
  Math.sign((to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x));

type Segment = [Point, Point];

const segmentsCross = ([start, end]: Segment, [otherStart, otherEnd]: Segment) =>
  turn(start, end, otherStart) * turn(start, end, otherEnd) < 0 &&
  turn(otherStart, otherEnd, start) * turn(otherStart, otherEnd, end) < 0;

const segments = (points: Point[]) =>
  points.slice(1).map((point, index): Segment => [points[index]!, point]);

function siblingCrossings(draft: Pick<DesignDraft, "materials" | "layout">) {
  const { links, along } = drawn(draft);
  return Map.groupBy(links, (link) => link.source)
    .values()
    .flatMap((siblings) =>
      siblings.flatMap((link, index) =>
        siblings
          .slice(index + 1)
          .filter((other) =>
            segments(along(link.id)).some((segment) =>
              segments(along(other.id)).some((otherSegment) =>
                segmentsCross(segment, otherSegment),
              ),
            ),
          )
          .map((other) => `${link.id} x ${other.id}`),
      ),
    )
    .toArray();
}

function crossings(draft: Pick<DesignDraft, "materials" | "layout">) {
  const { boxes, links, along } = drawn(draft);
  return links.filter((link) => {
    const points = along(link.id).slice(1, -1);
    return boxes
      .entries()
      .some(
        ([id, box]) =>
          id !== link.source &&
          id !== link.target &&
          points.some(
            (point) =>
              point.x > box.x &&
              point.x < box.x + box.width &&
              point.y > box.y &&
              point.y < box.y + box.height,
          ),
      );
  });
}

function generatedStudy(mergeCount: number): DesignDraft {
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 16807) % 2147483647;
    return Math.floor((seed / 2147483647) * below);
  };
  const fanOut = [6, 4, 4, 4, 12];
  const levels = fanOut.reduce<string[][]>(
    (built, most, depth) => [
      ...built,
      built[depth]!.flatMap((parent) =>
        Array.from(
          { length: depth === 0 ? most : random(most) },
          (_, index) => `${parent}.${index}`,
        ),
      ),
    ],
    [["root"]],
  );
  const tree: DesignMaterial[] = levels.flatMap((level, depth) =>
    level.map((id) => ({
      id,
      sequenced: depth >= 3,
      ...(depth > 0 && { from: { of: id.slice(0, id.lastIndexOf(".")), part: "slice" as const } }),
    })),
  );
  const pick = (level: string[]) => level[random(level.length)]!;
  const merges: DesignMaterial[] = Array.from({ length: mergeCount }, (_, index) => ({
    id: `merge${index}`,
    sequenced: false,
    from: { of: [pick(levels[2]!), pick(levels[3]!)], part: "remade" },
  }));
  const materials = [...tree, ...merges];
  const ids = materials.map((material) => material.id);
  return syncSamples(
    { materials, layout: layered(ids, { materials }), pieceOrder: {}, partOrder: [] },
    [
      ...materials.filter((material) => material.sequenced).map((material) => material.id),
      ...Array.from({ length: 40 }, (_, index) => `free${index}`),
    ],
  );
}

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

  test("gives each subtree its own rows and centers a parent on its children", () => {
    const materials = [
      sample("r1"),
      sample("r2"),
      ...["x", "y", "z"].map((id) => sample(id, "r1")),
      ...["u", "v"].map((id) => sample(id, "r2")),
    ];
    const ids = ["r1", "r2", "x", "y", "z", "u", "v"];
    const places = layered(ids, { materials });
    const top = new Map(places.map((place) => [place.id, place.y]));
    expect(places.map((place) => place.id)).toEqual(ids);
    expect(overlaps(places)).toBe(false);
    expect(top.get("r1")).toBe(top.get("y"));
    expect(top.get("r2")).toBe((top.get("u")! + top.get("v")!) / 2);
    expect(top.get("z")).toBeLessThan(top.get("u")!);
  });

  test("places nodes with no arrows in one column", () => {
    const places = layered(["a", "b", "c"], { materials: [] });
    expect(new Set(places.map((place) => place.x))).toEqual(new Set([0]));
    expect(overlaps(places)).toBe(false);
  });

  test("a large tree with wide fan-outs: no box overlaps another, no arrow crosses a box", () => {
    const draft = generatedStudy(0);
    expect(draft.layout.length).toBeGreaterThan(200);
    expect(overlaps(draft.layout)).toBe(false);
    expect(crossings(draft)).toEqual([]);
  });

  test("a root with ten children, each with a chain of three: a clean fan-out", () => {
    const arms = Array.from({ length: 10 }, (_, index) => `arm${index}`);
    const materials: DesignMaterial[] = [
      { id: "root", sequenced: false },
      ...arms.flatMap((arm) => [
        { id: arm, sequenced: false, from: { of: "root", part: "portion" as const } },
        sample(`${arm}.r1`, arm),
        sample(`${arm}.r2`, `${arm}.r1`),
        sample(`${arm}.r3`, `${arm}.r2`),
      ]),
    ];
    const ids = materials.map((material) => material.id);
    const draft = { materials, layout: layered(ids, { materials }) };
    expect(overlaps(draft.layout)).toBe(false);
    expect(crossings(draft)).toEqual([]);
    expect(siblingCrossings(draft)).toEqual([]);
  });

  test("three arms remade into one library: no arrow crosses a box or a sibling", () => {
    const arms = ["cross", "human", "mouse"];
    const materials: DesignMaterial[] = [
      sample("input"),
      ...arms.flatMap((arm) => [
        { id: `aliquot-${arm}`, sequenced: false, from: { of: "input", part: "portion" as const } },
        sample(`round1-${arm}`, `aliquot-${arm}`),
        sample(`round2-${arm}`, `round1-${arm}`),
      ]),
      {
        id: "library",
        sequenced: true,
        from: { of: arms.map((arm) => `round1-${arm}`), part: "remade" },
      },
    ];
    const ids = materials.map((material) => material.id);
    const draft = { materials, layout: layered(ids, { materials }) };
    expect(overlaps(draft.layout)).toBe(false);
    expect(crossings(draft)).toEqual([]);
    expect(siblingCrossings(draft)).toEqual([]);
  });

  test("with merges, only arrows that skip a column may cross a box", () => {
    const draft = generatedStudy(6);
    const column = new Map(draft.layout.map((place) => [place.id, place.x]));
    const skipping = crossings(draft).filter(
      (link) => column.get(link.target)! - column.get(link.source)! > column.get("root.0")!,
    );
    expect(overlaps(draft.layout)).toBe(false);
    expect(crossings(draft)).toEqual(skipping);
  });
});

describe.each(studies as unknown as { slug: string; table: Table }[])(
  "wizard draft of $slug",
  (study) => {
    test("no box overlaps another and no arrow crosses a box", () => {
      const samples = study.table.rows.map((row) => ({ id: row.id, name: row.id, meta: row.meta }));
      const columns = [...study.table.columns];
      const draft = wizardDraft(samples, columns, suggestedAnswers(samples, columns));
      expect(overlaps(draft.layout)).toBe(false);
      expect(crossings(draft)).toEqual([]);
    });
  },
);
