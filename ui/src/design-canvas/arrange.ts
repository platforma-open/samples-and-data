import type { Box, Point } from "./geometry";
import { arrowRoom } from "./geometry";
import type { Axis, Grid } from "./snap";
import { bandGap, boundsOf, gridOf, ranksOf, spread } from "./snap";

const centerY = (box: Box) => box.y + box.height / 2;

function usualGap(gaps: number[]) {
  const counts = Map.groupBy(
    gaps.filter((gap) => gap >= 0.5).map((gap) => Math.round(gap)),
    (gap) => gap,
  );
  if (counts.size === 0) {
    return arrowRoom;
  }
  const most = Math.max(...counts.values().map((group) => group.length));
  const common = counts
    .entries()
    .filter(([, group]) => group.length === most)
    .map(([gap]) => gap)
    .toArray()
    .sort((first, second) => first - second);
  return common[Math.floor((common.length - 1) / 2)]!;
}

function rowsOf(boxes: Box[]) {
  const rows: number[][] = [];
  let bottom = -Infinity;
  for (const index of boxes
    .keys()
    .toArray()
    .sort((first, second) => centerY(boxes[first]!) - centerY(boxes[second]!))) {
    const box = boxes[index]!;
    if (centerY(box) >= bottom) {
      rows.push([]);
      bottom = -Infinity;
    }
    rows.at(-1)!.push(index);
    bottom = Math.max(bottom, box.y + box.height);
  }
  return rows.map((row) => row.sort((first, second) => boxes[first]!.x - boxes[second]!.x));
}

function startsOf(sizes: number[], first: number, gap: number) {
  const starts = [first];
  for (const size of sizes.slice(0, -1)) {
    starts.push(starts.at(-1)! + size + gap);
  }
  return starts;
}

const bandGaps = (boxes: Box[], grid: Grid, axis: Axis) =>
  grid[axis].slice(1).map((_, rank) => bandGap(boxes, grid, axis, rank + 1));

function messyGrid(boxes: Box[]) {
  const rows = rowsOf(boxes);
  const columns = Array.from({ length: Math.max(...rows.map((row) => row.length)) }, (_, rank) =>
    rows.map((row) => row[rank]).filter((index) => index !== undefined),
  );
  const gap = {
    x: usualGap(
      rows.flatMap((row) =>
        row.slice(1).map((index, rank) => {
          const previous = boxes[row[rank]!]!;
          return boxes[index]!.x - previous.x - previous.width;
        }),
      ),
    ),
    y: usualGap(bandGaps(boxes, { x: columns, y: rows }, "y")),
  };
  return { grid: { x: columns, y: rows }, gap };
}

/** Tidies boxes as Figma's Tidy up does: a row or column gets its most common gap; anything else becomes a grid at the top-left of its bounds, keeping its rows, columns and holes. */
export function arrangeInGrid(boxes: Box[]): Point[] {
  const found = gridOf(boxes);
  if (found !== undefined && (found.x.length === 1 || found.y.length === 1)) {
    const axis = found.x.length === 1 ? "y" : "x";
    return spread(boxes, found, axis, usualGap(bandGaps(boxes, found, axis)));
  }
  const { grid, gap } =
    found === undefined
      ? messyGrid(boxes)
      : {
          grid: found,
          gap: {
            x: usualGap(bandGaps(boxes, found, "x")),
            y: usualGap(bandGaps(boxes, found, "y")),
          },
        };
  const bounds = boundsOf(boxes);
  const lefts = startsOf(
    grid.x.map((band) => Math.max(...band.map((index) => boxes[index]!.width))),
    bounds.x,
    gap.x,
  );
  const tops = startsOf(
    grid.y.map((band) => Math.max(...band.map((index) => boxes[index]!.height))),
    bounds.y,
    gap.y,
  );
  const column = ranksOf(grid.x);
  const row = ranksOf(grid.y);
  return boxes.map((_, index) => ({ x: lefts[column.get(index)!]!, y: tops[row.get(index)!]! }));
}
