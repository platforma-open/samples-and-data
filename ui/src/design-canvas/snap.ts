import type { Box, Point } from "./geometry";

/** A canvas axis: `x` runs left to right, `y` top to bottom. */
export type Axis = "x" | "y";

/** A guide line at `at` on `axis`, running from `from` to `to` on the other axis. */
export type Guide = { axis: Axis; at: number; from: number; to: number };

/** A gap from `from` to `to` on `axis`, drawn at `at` on the other axis. */
export type Gap = { axis: Axis; from: number; to: number; at: number };

/** The boxes a drag can snap to, and each box's nearest neighbor after it on each axis. */
export type SnapTargets = { boxes: Box[]; pairs: Record<Axis, [Box, Box][]> };

/** Where a snapped drag lands: the shift to apply, and the guides and gaps to draw. */
export type Snap = { shift: Point; guides: Guide[]; gaps: Gap[] };

const axes: Axis[] = ["x", "y"];
const across: Record<Axis, Axis> = { x: "y", y: "x" };
const sizeOf = (box: Box, axis: Axis) => (axis === "x" ? box.width : box.height);
const endOf = (box: Box, axis: Axis) => box[axis] + sizeOf(box, axis);
const lines = (box: Box, axis: Axis) => [
  box[axis],
  box[axis] + sizeOf(box, axis) / 2,
  endOf(box, axis),
];
const overlap = (first: Box, second: Box, axis: Axis) =>
  first[axis] < endOf(second, axis) && second[axis] < endOf(first, axis);
const same = (first: number, second: number) => Math.abs(first - second) < 0.5;
const middle = (first: Box, second: Box, axis: Axis) =>
  (Math.max(first[axis], second[axis]) + Math.min(endOf(first, axis), endOf(second, axis))) / 2;

const nearest = (boxes: Box[], score: (box: Box) => number) =>
  boxes.reduce<Box | undefined>(
    (best, box) => (best === undefined || score(box) < score(best) ? box : best),
    undefined,
  );

function nextOf(boxes: Box[], box: Box, axis: Axis) {
  return nearest(
    boxes.filter((other) => other[axis] >= endOf(box, axis) && overlap(box, other, across[axis])),
    (other) => other[axis],
  );
}

/** The snap targets among boxes by node id, without the `moving` ones; built once when a drag starts. */
export function snapTargets(placed: Map<string, Box>, moving: Set<string>): SnapTargets {
  const boxes = placed
    .entries()
    .filter(([id]) => !moving.has(id))
    .map(([, box]) => box)
    .toArray();
  const pairsOn = (axis: Axis) =>
    boxes
      .map((box) => {
        const next = nextOf(boxes, box, axis);
        if (next === undefined) {
          return undefined;
        }
        return [box, next] as [Box, Box];
      })
      .filter((pair) => pair !== undefined);
  return { boxes, pairs: { x: pairsOn("x"), y: pairsOn("y") } };
}

function neighbors(targets: SnapTargets, moving: Box, axis: Axis) {
  const inRow = targets.boxes.filter((box) => overlap(box, moving, across[axis]));
  return {
    before: nearest(
      inRow.filter((box) => endOf(box, axis) <= moving[axis]),
      (box) => -endOf(box, axis),
    ),
    after: nearest(
      inRow.filter((box) => box[axis] >= endOf(moving, axis)),
      (box) => box[axis],
    ),
    pairs: targets.pairs[axis].filter(
      ([first, second]) =>
        overlap(first, moving, across[axis]) && overlap(second, moving, across[axis]),
    ),
  };
}

const gapOf = ([first, second]: [Box, Box], axis: Axis) => second[axis] - endOf(first, axis);

function shifts(targets: SnapTargets, moving: Box, axis: Axis) {
  const aligned = targets.boxes.flatMap((box) =>
    lines(box, axis).flatMap((line) => lines(moving, axis).map((own) => line - own)),
  );
  const { before, after, pairs } = neighbors(targets, moving, axis);
  const gaps = pairs.map((pair) => gapOf(pair, axis));
  const spaced = [
    ...(before === undefined ? [] : gaps.map((gap) => endOf(before, axis) + gap - moving[axis])),
    ...(after === undefined ? [] : gaps.map((gap) => after[axis] - gap - endOf(moving, axis))),
    ...(before === undefined || after === undefined
      ? []
      : [(endOf(before, axis) + after[axis] - sizeOf(moving, axis)) / 2 - moving[axis]]),
  ];
  return [...aligned, ...spaced];
}

function bestShift(targets: SnapTargets, moving: Box, axis: Axis, threshold: number) {
  const best = shifts(targets, moving, axis)
    .filter((shift) => Math.abs(shift) <= threshold)
    .reduce((closest, shift) => (Math.abs(shift) < Math.abs(closest) ? shift : closest), Infinity);
  return Number.isFinite(best) ? best : 0;
}

function guidesOf(targets: SnapTargets, moving: Box, axis: Axis): Guide[] {
  const other = across[axis];
  const touching = targets.boxes.flatMap((box) =>
    lines(box, axis)
      .filter((line) => lines(moving, axis).some((own) => same(line, own)))
      .map((at) => ({
        at,
        from: Math.min(box[other], moving[other]),
        to: Math.max(endOf(box, other), endOf(moving, other)),
      })),
  );
  return Array.from(Map.groupBy(touching, (guide) => Math.round(guide.at)).values(), (group) => ({
    axis,
    at: group[0]!.at,
    from: Math.min(...group.map((guide) => guide.from)),
    to: Math.max(...group.map((guide) => guide.to)),
  }));
}

function gapsOf(targets: SnapTargets, moving: Box, axis: Axis): Gap[] {
  const { before, after, pairs } = neighbors(targets, moving, axis);
  const own = [
    ...(before === undefined ? [] : [[before, moving] as [Box, Box]]),
    ...(after === undefined ? [] : [[moving, after] as [Box, Box]]),
  ];
  const all = [...own, ...pairs];
  const matched = own.filter((pair) =>
    all.some((other) => other !== pair && same(gapOf(other, axis), gapOf(pair, axis))),
  );
  const shown = all.filter((pair) =>
    matched.some((mine) => same(gapOf(mine, axis), gapOf(pair, axis))),
  );
  return shown.map(([first, second]) => ({
    axis,
    from: endOf(first, axis),
    to: second[axis],
    at: middle(first, second, across[axis]),
  }));
}

/** Snaps `moving` to the edges, centers and equal gaps of the targets within `threshold`, in canvas units. */
export function snap(targets: SnapTargets, moving: Box, threshold: number): Snap {
  const shift = {
    x: bestShift(targets, moving, "x", threshold),
    y: bestShift(targets, moving, "y", threshold),
  };
  const placed = { ...moving, x: moving.x + shift.x, y: moving.y + shift.y };
  return {
    shift,
    guides: axes.flatMap((axis) => guidesOf(targets, placed, axis)),
    gaps: axes.flatMap((axis) => gapsOf(targets, placed, axis)),
  };
}

/** The smallest box around `boxes`. */
export function boundsOf(boxes: Box[]): Box {
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((box) => endOf(box, "x"))) - left,
    height: Math.max(...boxes.map((box) => endOf(box, "y"))) - top,
  };
}

/** Boxes that stand in one row or column: the axis, and the box indices in order along it. */
export type Lineup = { axis: Axis; order: number[] };

/** The row or column that two or more boxes form, each overlapping the next across it; none otherwise. */
export function lineupOf(boxes: Box[]): Lineup | undefined {
  if (boxes.length < 2) {
    return undefined;
  }
  const lineups = axes.map((axis) => ({
    axis,
    order: boxes
      .keys()
      .toArray()
      .toSorted((first, second) => boxes[first]![axis] - boxes[second]![axis]),
  }));
  return lineups.find(({ axis, order }) =>
    order.slice(1).every((index, rank) => {
      const previous = boxes[order[rank]!]!;
      const next = boxes[index]!;
      return next[axis] >= endOf(previous, axis) && overlap(previous, next, across[axis]);
    }),
  );
}

/** The gaps between neighbors in a lineup, in order. */
export function lineupGaps(boxes: Box[], { axis, order }: Lineup): Gap[] {
  return order.slice(1).map((index, rank) => {
    const previous = boxes[order[rank]!]!;
    const next = boxes[index]!;
    return {
      axis,
      from: endOf(previous, axis),
      to: next[axis],
      at: middle(previous, next, across[axis]),
    };
  });
}

/** The positions of a lineup's boxes with every gap set to `gap`; the first box stays. */
export function spread(boxes: Box[], { axis, order }: Lineup, gap: number): Point[] {
  const start = boxes[order[0]!]![axis];
  const rankOf = new Map(order.map((index, rank) => [index, rank]));
  return boxes.map((box, index) => {
    const rank = rankOf.get(index)!;
    const before = order
      .slice(0, rank)
      .reduce((sum, earlier) => sum + sizeOf(boxes[earlier]!, axis), 0);
    const at = start + before + rank * gap;
    return axis === "x" ? { x: at, y: box.y } : { x: box.x, y: at };
  });
}
