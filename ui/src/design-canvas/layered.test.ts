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
import { arrowRoom, headSize, linkEnds, outward, route, routeAt } from "./geometry";
import { arrangedByArrows, cleanedUp, layered, roomBetween } from "./layered";
import { nodeSize, syncSamples } from "./sync";

const sample = (id: string, of?: string | string[]): DesignMaterial => ({
  id,
  sequenced: true,
  ...(of !== undefined && { from: { of, part: Array.isArray(of) ? "portion" : "slice" } }),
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
    const pieces = route(from, outward(to, headSize));
    return Array.from({ length: samplesAlong + 1 }, (_, index) =>
      routeAt(pieces, index / samplesAlong),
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

const captionLift = 6;
const captionClearance = 16;

const siblingCrossings = (draft: Pick<DesignDraft, "materials" | "layout">) =>
  sharedEndCrossings(draft, "source");

function sharedEndCrossings(
  draft: Pick<DesignDraft, "materials" | "layout">,
  end: "source" | "target",
) {
  const { links, along } = drawn(draft);
  return Map.groupBy(links, (link) => link[end])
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
    from: { of: [pick(levels[2]!), pick(levels[3]!)], part: "portion" },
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

  test("with merges, no arrow crosses a box, also one that skips a column", () => {
    const draft = generatedStudy(6);
    expect(overlaps(draft.layout)).toBe(false);
    expect(crossings(draft)).toEqual([]);
  });

  describe("a pool of a sample, its later state and a third sample", () => {
    const materials: DesignMaterial[] = [
      sample("first"),
      sample("start"),
      { id: "later", sequenced: true, from: { of: "start", part: "later" } },
      { id: "pool", sequenced: false, from: { of: ["first", "later", "start"], part: "portion" } },
      sample("library", "pool"),
    ];
    const ids = materials.map((material) => material.id);

    test.each([[ids], [ids.toReversed()], [["start", "later", "first", "pool", "library"]]])(
      "laid out from %j: no arrow crosses a box or an arrow at a shared end",
      (order) => {
        const draft = { materials, layout: layered(order, { materials }) };
        expect(overlaps(draft.layout)).toBe(false);
        expect(crossings(draft)).toEqual([]);
        expect(siblingCrossings(draft)).toEqual([]);
        expect(sharedEndCrossings(draft, "target")).toEqual([]);
      },
    );

    test("the later arrow keeps clear of the others, so its caption marks it alone", () => {
      const draft = { materials, layout: layered(ids, { materials }) };
      const { links, along } = drawn(draft);
      const middle = along("start>later")[samplesAlong / 2]!;
      const caption = { x: middle.x, y: middle.y - captionLift };
      const nearest = Math.min(
        ...links
          .filter((link) => link.id !== "start>later")
          .flatMap((link) => along(link.id))
          .map((point) => Math.hypot(point.x - caption.x, point.y - caption.y)),
      );
      expect(nearest).toBeGreaterThan(captionClearance);
    });
  });
});

describe("cleanedUp", () => {
  const materials = [sample("root"), sample("a", "root"), sample("b", "root"), sample("c", "a")];
  const scattered = [
    { id: "c", x: 900, y: 40 },
    { id: "loose2", x: 50, y: 700 },
    { id: "b", x: 300, y: 500 },
    { id: "root", x: 120, y: 300 },
    { id: "loose1", x: 600, y: 650 },
    { id: "a", x: 400, y: 100 },
  ];

  test("lays out by lineage from the drawing's corner, keeps the top-to-bottom order and the layout order", () => {
    const layout = cleanedUp({ materials, layout: scattered });
    const at = new Map(layout.map((place) => [place.id, place]));
    expect(layout.map((place) => place.id)).toEqual(scattered.map((place) => place.id));
    expect(overlaps(layout)).toBe(false);
    expect(crossings({ materials, layout })).toEqual([]);
    expect(at.get("root")).toMatchObject({
      x: 50,
      y: at.get("a")!.y + (at.get("b")!.y - at.get("a")!.y) / 2,
    });
    expect(at.get("a")!.y).toBeLessThan(at.get("b")!.y);
    expect(Math.min(...layout.map((place) => place.y))).toBe(40);
  });

  test("puts unconnected samples in a grid below, in reading order", () => {
    const at = new Map(
      cleanedUp({ materials, layout: scattered }).map((place) => [place.id, place]),
    );
    const lowest = Math.max(...["root", "a", "b", "c"].map((id) => at.get(id)!.y));
    expect(at.get("loose1")!.y).toBeGreaterThan(lowest);
    expect(at.get("loose1")!.y).toBe(at.get("loose2")!.y);
    expect(at.get("loose1")!.x).toBeLessThan(at.get("loose2")!.x);
  });

  test("is stable: a second clean-up moves nothing", () => {
    const once = cleanedUp({ materials, layout: scattered });
    expect(cleanedUp({ materials, layout: once })).toEqual(once);
  });
});

describe("arrangedByArrows", () => {
  const pairs = ["a", "b", "c"];
  const materials = pairs.map((pair) => sample(`${pair}2`, `${pair}1`));
  const diagonal = pairs.flatMap((pair, index) => [
    { id: `${pair}1`, x: 300 + 20 * index, y: 100 + 150 * index },
    { id: `${pair}2`, x: 560 - 30 * index, y: 170 + 150 * index },
  ]);
  const all = new Set(diagonal.map((place) => place.id));

  test("lays each parent and child out in one row, rows in their vertical order, from the selection's corner", () => {
    const at = new Map(
      arrangedByArrows({ materials, layout: diagonal }, all)!.map((place) => [place.id, place]),
    );
    const rows = pairs.map((pair) => at.get(`${pair}1`)!.y);
    for (const pair of pairs) {
      expect(at.get(`${pair}2`)!.y).toBe(at.get(`${pair}1`)!.y);
      expect(at.get(`${pair}2`)!.x).toBeGreaterThan(at.get(`${pair}1`)!.x + nodeSize.width);
      expect(at.get(`${pair}1`)!.x).toBe(300);
    }
    expect(rows[0]).toBe(100);
    expect(rows[2]! - rows[1]!).toBe(rows[1]! - rows[0]!);
    expect(rows[1]! - rows[0]!).toBeGreaterThan(nodeSize.height);
  });

  test("keeps a node with no arrow inside the selection in the first column, in its vertical order", () => {
    const lone = { id: "lone", x: 900, y: 260 };
    const at = new Map(
      arrangedByArrows({ materials, layout: [...diagonal, lone] }, new Set([...all, "lone"]))!.map(
        (place) => [place.id, place],
      ),
    );
    expect(at.get("lone")!.x).toBe(300);
    expect(at.get("lone")!.y).toBeGreaterThan(at.get("b1")!.y);
    expect(at.get("lone")!.y).toBeLessThan(at.get("c1")!.y);
  });

  test("ignores arrows that leave the selection, and gives nothing without an arrow inside it", () => {
    expect(arrangedByArrows({ materials, layout: diagonal }, new Set(["a1", "b1", "c2"]))).toBe(
      undefined,
    );
  });
});

describe("roomBetween", () => {
  const materials = [
    sample("p"),
    sample("q", "p"),
    sample("sibling", "p"),
    sample("beyond", "q"),
    sample("loose"),
  ];
  const row = [
    { id: "p", x: 0, y: 0 },
    { id: "q", x: nodeSize.width + 100, y: 0 },
    { id: "sibling", x: nodeSize.width + 100, y: -200 },
    { id: "beyond", x: 2 * nodeSize.width + 200, y: 200 },
    { id: "loose", x: 2 * nodeSize.width + 200, y: 600 },
  ];

  test("pushes the child and the connected drawing beyond it away until the node and two arrows fit", () => {
    const { layout, at } = roomBetween({ materials, layout: row }, "p", "q");
    const left = new Map(layout.map((place) => [place.id, place.x]));
    const shift = nodeSize.width + 2 * arrowRoom - 100;
    expect(left.get("q")).toBe(row[1]!.x + shift);
    expect(left.get("sibling")).toBe(row[2]!.x + shift);
    expect(left.get("beyond")).toBe(row[3]!.x + shift);
    expect(left.get("loose")).toBe(row[4]!.x);
    expect(left.get("p")).toBe(0);
    expect(at).toEqual({ x: nodeSize.width + arrowRoom, y: 0 });
    expect(overlaps([...layout, { id: "new", ...at }])).toBe(false);
  });

  test("moves nothing when the gap already fits, and centers the node in it", () => {
    const wide = row.map((place) => (place.id === "q" ? { ...place, x: 1000 } : place));
    const { layout, at } = roomBetween({ materials, layout: wide }, "p", "q");
    expect(layout).toEqual(wide);
    expect(at).toEqual({ x: 500, y: 0 });
  });

  test("works against the arrow direction too", () => {
    const { layout, at } = roomBetween({ materials, layout: row }, "q", "p");
    const left = new Map(layout.map((place) => [place.id, place.x]));
    expect(left.get("q")).toBe(row[1]!.x);
    expect(left.get("p")! + nodeSize.width + arrowRoom).toBe(at.x);
    expect(overlaps([...layout, { id: "new", ...at }])).toBe(false);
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
