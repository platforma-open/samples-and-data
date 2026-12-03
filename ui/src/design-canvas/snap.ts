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

const gapOf = ([first, second]: [Box, Box], axis: Axis) => second[axis] - endOf(first, axis);
const visibleGap = (pair: [Box, Box], axis: Axis) => gapOf(pair, axis) >= 0.5;

function nextOf(sorted: Box[], box: Box, axis: Axis) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middleIndex = (low + high) >> 1;
    if (sorted[middleIndex]![axis] < endOf(box, axis)) {
      low = middleIndex + 1;
    } else {
      high = middleIndex;
    }
  }
  for (let index = low; index < sorted.length; index++) {
    if (overlap(box, sorted[index]!, across[axis])) {
      return sorted[index];
    }
  }
  return undefined;
}

function pairsOn(boxes: Box[], axis: Axis) {
  const sorted = boxes.toSorted((first, second) => first[axis] - second[axis]);
  return boxes
    .map((box) => {
      const next = nextOf(sorted, box, axis);
      if (next === undefined || !visibleGap([box, next], axis)) {
        return undefined;
      }
      return [box, next] as [Box, Box];
    })
    .filter((pair) => pair !== undefined);
}

/** The snap targets among boxes by node id inside `within`, without the `moving` ones; built once when a drag starts. */
export function snapTargets(
  placed: Map<string, Box>,
  moving: Set<string>,
  within: Box,
): SnapTargets {
  const boxes = placed
    .entries()
    .filter(
      ([id, box]) => !moving.has(id) && overlap(box, within, "x") && overlap(box, within, "y"),
    )
    .map(([, box]) => box)
    .toArray();
  return { boxes, pairs: { x: pairsOn(boxes, "x"), y: pairsOn(boxes, "y") } };
}

function neighbors(targets: SnapTargets, moving: Box, axis: Axis) {
  const inRow = targets.boxes.filter((box) => overlap(box, moving, across[axis]));
  const under = (box: Box) => overlap(box, moving, axis) && overlap(box, moving, across[axis]);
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
        overlap(first, moving, across[axis]) &&
        overlap(second, moving, across[axis]) &&
        !under(first) &&
        !under(second),
    ),
  };
}

function alignedShifts(targets: SnapTargets, moving: Box, axis: Axis) {
  return targets.boxes.flatMap((box) =>
    lines(box, axis).flatMap((line) => lines(moving, axis).map((own) => line - own)),
  );
}

function spacedShifts(targets: SnapTargets, moving: Box, axis: Axis) {
  const { before, after, pairs } = neighbors(targets, moving, axis);
  const gaps = pairs.map((pair) => gapOf(pair, axis));
  return [
    ...(before === undefined ? [] : gaps.map((gap) => endOf(before, axis) + gap - moving[axis])),
    ...(after === undefined ? [] : gaps.map((gap) => after[axis] - gap - endOf(moving, axis))),
    ...(before === undefined || after === undefined
      ? []
      : [(endOf(before, axis) + after[axis] - sizeOf(moving, axis)) / 2 - moving[axis]]),
  ];
}

const closest = (shifts: number[], threshold: number) =>
  shifts
    .filter((shift) => Math.abs(shift) <= threshold)
    .reduce<number | undefined>(
      (best, shift) => (best === undefined || Math.abs(shift) < Math.abs(best) ? shift : best),
      undefined,
    );

type Choice = { shift: number; kind: "aligned" | "spaced" };

function choose(targets: SnapTargets, moving: Box, axis: Axis, threshold: number): Choice {
  const aligned = closest(alignedShifts(targets, moving, axis), threshold);
  const spaced = closest(spacedShifts(targets, moving, axis), threshold);
  if (spaced !== undefined && (aligned === undefined || Math.abs(spaced) < Math.abs(aligned))) {
    return { shift: spaced, kind: "spaced" };
  }
  return { shift: aligned ?? 0, kind: "aligned" };
}

function settle(
  targets: SnapTargets,
  moving: Box,
  threshold: number,
  choice: Record<Axis, Choice>,
): Box {
  const placed = { ...moving, x: moving.x + choice.x.shift, y: moving.y + choice.y.shift };
  const unmarked = axes.find(
    (axis) => choice[axis].kind === "spaced" && gapsOf(targets, placed, axis).length === 0,
  );
  if (unmarked === undefined) {
    return placed;
  }
  const aligned = closest(alignedShifts(targets, moving, unmarked), threshold) ?? 0;
  return settle(targets, moving, threshold, {
    ...choice,
    [unmarked]: { shift: aligned, kind: "aligned" },
  });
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
  ].filter((pair) => visibleGap(pair, axis));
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
  const placed = settle(targets, moving, threshold, {
    x: choose(targets, moving, "x", threshold),
    y: choose(targets, moving, "y", threshold),
  });
  return {
    shift: { x: placed.x - moving.x, y: placed.y - moving.y },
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

function lineupOf(boxes: Box[]) {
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

/** Box indices in bands along each axis, in order: each column is an `x` band, each row a `y` band. */
export type Grid = Record<Axis, number[][]>;

function bandsOf(boxes: Box[], axis: Axis) {
  const bands: number[][] = [];
  let end = -Infinity;
  for (const index of boxes
    .keys()
    .toArray()
    .sort((first, second) => boxes[first]![axis] - boxes[second]![axis])) {
    if (boxes[index]![axis] >= end) {
      bands.push([]);
    }
    bands.at(-1)!.push(index);
    end = Math.max(end, endOf(boxes[index]!, axis));
  }
  return bands;
}

/** The rank of each box's band, by box index. */
export const ranksOf = (bands: number[][]) =>
  new Map(bands.flatMap((band, rank) => band.map((index) => [index, rank])));

const spanOf = (boxes: Box[], band: number[], axis: Axis) => ({
  start: Math.min(...band.map((index) => boxes[index]![axis])),
  end: Math.max(...band.map((index) => endOf(boxes[index]!, axis))),
});

/** A gap between neighbors in a grid: the band after it on its axis, and where the neighbors' overlap across it ends. */
export type GridGap = Gap & { band: number; overlapEnd: number };

/** The gaps between neighbors in adjacent bands of a grid, axis by axis. */
export function gridGaps(boxes: Box[], grid: Grid): GridGap[] {
  return axes.flatMap((axis) => {
    const bandOf = ranksOf(grid[axis]);
    return grid[across[axis]].flatMap((line) => {
      const order = line.toSorted((first, second) => bandOf.get(first)! - bandOf.get(second)!);
      return order
        .slice(1)
        .map((index, rank) => {
          const previous = boxes[order[rank]!]!;
          const next = boxes[index]!;
          const band = bandOf.get(index)!;
          if (band !== bandOf.get(order[rank]!)! + 1) {
            return undefined;
          }
          return {
            axis,
            from: endOf(previous, axis),
            to: next[axis],
            at: middle(previous, next, across[axis]),
            band,
            overlapEnd: Math.min(endOf(previous, across[axis]), endOf(next, across[axis])),
          };
        })
        .filter((gap) => gap !== undefined);
    });
  });
}

/** The gap before band `band` on `axis`. */
export const bandGap = (boxes: Box[], grid: Grid, axis: Axis, band: number) =>
  spanOf(boxes, grid[axis][band]!, axis).start - spanOf(boxes, grid[axis][band - 1]!, axis).end;

/** The row, column or grid of rows and columns that two or more boxes form, at most one box per cell; none otherwise. */
export function gridOf(boxes: Box[]): Grid | undefined {
  if (boxes.length < 2) {
    return undefined;
  }
  const lineup = lineupOf(boxes);
  if (lineup !== undefined) {
    const each = lineup.order.map((index) => [index]);
    return lineup.axis === "x" ? { x: each, y: [lineup.order] } : { x: [lineup.order], y: each };
  }
  const grid = { x: bandsOf(boxes, "x"), y: bandsOf(boxes, "y") };
  if (grid.x.length < 2 || grid.y.length < 2) {
    return undefined;
  }
  const columnOf = ranksOf(grid.x);
  const cells = new Set(
    grid.y.flatMap((band, row) => band.map((index) => `${columnOf.get(index)},${row}`)),
  );
  const gaps = gridGaps(boxes, grid);
  const bridged = axes.every(
    (axis) =>
      new Set(gaps.filter((gap) => gap.axis === axis).map((gap) => gap.band)).size ===
      grid[axis].length - 1,
  );
  if (cells.size !== boxes.length || !bridged) {
    return undefined;
  }
  return grid;
}

/** The positions of a grid's boxes with every gap on `axis` set to `gap`; the first band stays. */
export function spread(boxes: Box[], grid: Grid, axis: Axis, gap: number): Point[] {
  const shifts = new Map<number, number>();
  let at = spanOf(boxes, grid[axis][0]!, axis).start;
  for (const band of grid[axis]) {
    const span = spanOf(boxes, band, axis);
    for (const index of band) {
      shifts.set(index, at - span.start);
    }
    at += span.end - span.start + gap;
  }
  return boxes.map((box, index) => {
    const shift = shifts.get(index)!;
    return axis === "x" ? { x: box.x + shift, y: box.y } : { x: box.x, y: box.y + shift };
  });
}
