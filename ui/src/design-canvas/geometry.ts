import type { ComputedRef, InjectionKey } from "vue";

/** A node box on the canvas. */
export type Box = { x: number; y: number; width: number; height: number };
/** A point on the canvas. */
export type Point = { x: number; y: number };
/** Where an arrow meets a node, and the outward direction there. */
export type End = Point & { normal: Point };

/** The box of a laid-out canvas node; none until the node is measured. */
export function nodeBox(
  node: { computedPosition: Point; dimensions: { width: number; height: number } } | undefined,
): Box | undefined {
  if (node === undefined || node.dimensions.width === 0) {
    return undefined;
  }
  return { ...node.computedPosition, ...node.dimensions };
}

/** A box of zero size at a point, so a free pointer can stand in for a node. */
export const pointBox = (point: Point): Box => ({ ...point, width: 0, height: 0 });

/** Whether a point lies in a box, edges included. */
export const contains = (box: Box, point: Point) =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

const overlap = (first: Box, second: Box) =>
  first.x < second.x + second.width &&
  second.x < first.x + first.width &&
  first.y < second.y + second.height &&
  second.y < first.y + first.height;

/** Where a square button of `size` goes next to `selection`, clear of `others` and inside `area`: above the top-right corner, else right of it, below the bottom-right corner, or left of the top-left one. */
export function buttonSpot(
  selection: Box,
  others: Box[],
  area: { width: number; height: number },
  size: number,
  gap: number,
): Point {
  const right = selection.x + selection.width;
  const spots = [
    { x: right - size, y: selection.y - gap - size },
    { x: right + gap, y: selection.y },
    { x: right - size, y: selection.y + selection.height + gap },
    { x: selection.x - gap - size, y: selection.y },
  ];
  const inside = (spot: Point) => ({
    x: Math.min(Math.max(spot.x, 0), area.width - size),
    y: Math.min(Math.max(spot.y, 0), area.height - size),
  });
  const clear = (spot: Point) =>
    inside(spot).x === spot.x &&
    inside(spot).y === spot.y &&
    !others.some((other) => overlap({ ...spot, width: size, height: size }, other));
  return spots.find(clear) ?? inside(spots[0]!);
}

/** A side of a box. */
export type Side = "left" | "right" | "top" | "bottom";

const normals: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};
const opposite: Record<Side, Side> = {
  left: "right",
  right: "left",
  top: "bottom",
  bottom: "top",
};

const center = (box: Box): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** The free width between two boxes, in canvas pixels, that always takes an arrow side to side. */
export const arrowRoom = 80;

/** The sides of two boxes that face each other: left and right when an arrow has room between them, else along the axis where their centers lie further apart for the boxes' size. */
export function facingSides(from: Box, to: Box): [Side, Side] {
  const start = center(from);
  const end = center(to);
  const across = (end.x - start.x) / Math.max(1, from.width + to.width);
  const down = (end.y - start.y) / Math.max(1, from.height + to.height);
  const gapAcross = Math.abs(end.x - start.x) - (from.width + to.width) / 2;
  let side: Side = down >= 0 ? "bottom" : "top";
  if (gapAcross >= arrowRoom || Math.abs(across) >= Math.abs(down)) {
    side = across >= 0 ? "right" : "left";
  }
  return [side, opposite[side]];
}

/** The point at `share` along a side of a box, with the outward direction there. */
export function sideEnd(box: Box, side: Side, share = 0.5): End {
  const upright = side === "left" || side === "right";
  return {
    x: box.x + (upright ? (side === "right" ? box.width : 0) : share * box.width),
    y: box.y + (upright ? share * box.height : side === "bottom" ? box.height : 0),
    normal: normals[side],
  };
}

/** The ends of the canvas arrows by arrow id, provided to each arrow. */
export const endsKey: InjectionKey<ComputedRef<Map<string, LinkEnds>>> = Symbol("ends");

/** An arrow between two node boxes. */
export type Link = { id: string; source: string; target: string };
/** Where an arrow leaves its source and meets its target. */
export type LinkEnds = { from: End; to: End };

/** The ends of every link with known boxes, on the facing sides, spread in the order of the boxes they lead to. */
export function linkEnds(boxes: Map<string, Box>, links: Link[]): Map<string, LinkEnds> {
  const slots = links
    .map((link) => {
      const source = boxes.get(link.source);
      const target = boxes.get(link.target);
      if (source === undefined || target === undefined) {
        return undefined;
      }
      const [sourceSide, targetSide] = facingSides(source, target);
      return [
        {
          link: link.id,
          end: "from",
          node: link.source,
          box: source,
          side: sourceSide,
          toward: center(target),
        },
        {
          link: link.id,
          end: "to",
          node: link.target,
          box: target,
          side: targetSide,
          toward: center(source),
        },
      ] as const;
    })
    .filter((pair) => pair !== undefined)
    .flat();
  const placed = Map.groupBy(slots, (slot) => `${slot.node}\n${slot.side}`)
    .values()
    .flatMap((shared) => {
      const along = (slot: (typeof shared)[number]) =>
        slot.side === "left" || slot.side === "right" ? slot.toward.y : slot.toward.x;
      return shared
        .toSorted(
          (left, right) => along(left) - along(right) || left.link.localeCompare(right.link),
        )
        .map((slot, index) => ({
          ...slot,
          at: sideEnd(slot.box, slot.side, (index + 1) / (shared.length + 1)),
        }));
    });
  return new Map(
    Map.groupBy(placed, (slot) => slot.link)
      .entries()
      .map(([id, pair]) => [
        id,
        {
          from: pair.find((slot) => slot.end === "from")!.at,
          to: pair.find((slot) => slot.end === "to")!.at,
        },
      ]),
  );
}

const leastPull = 30;

/** The control points of the smooth curve from `start` to `end`. */
export function curve(start: End, end: End): [Point, Point, Point, Point] {
  const gap = (end.x - start.x) * start.normal.x + (end.y - start.y) * start.normal.y;
  const pull = Math.max(leastPull, Math.abs(gap) / 2);
  return [
    start,
    { x: start.x + start.normal.x * pull, y: start.y + start.normal.y * pull },
    { x: end.x + end.normal.x * pull, y: end.y + end.normal.y * pull },
    end,
  ];
}

/** The SVG path of a curve. */
export const curvePath = ([start, first, second, end]: Point[]) =>
  `M ${start!.x} ${start!.y} C ${first!.x} ${first!.y}, ${second!.x} ${second!.y}, ${end!.x} ${end!.y}`;

/** A point along a cubic curve, `t` from 0 to 1. */
export function pointAt([start, first, second, end]: Point[], t: number): Point {
  const u = 1 - t;
  const blend = (pick: (point: Point) => number) =>
    u ** 3 * pick(start!) +
    3 * u ** 2 * t * pick(first!) +
    3 * u * t ** 2 * pick(second!) +
    t ** 3 * pick(end!);
  return { x: blend((point) => point.x), y: blend((point) => point.y) };
}

/** The length of an arrowhead, in canvas pixels. */
export const headSize = 8;

/** An end moved out along its normal by `distance`. */
export const outward = (end: End, distance: number): End => ({
  ...end,
  x: end.x + end.normal.x * distance,
  y: end.y + end.normal.y * distance,
});

/** The arrowhead of `size` at the end of a curve, as an SVG path; it points along the curve's last control line. */
export function arrowhead(points: Point[], size = headSize): string {
  const tip = points.at(-1)!;
  const back = points.at(-2)!;
  const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
  const dx = (tip.x - back.x) / length;
  const dy = (tip.y - back.y) / length;
  const base = { x: tip.x - dx * size, y: tip.y - dy * size };
  const half = size / 2;
  return `M ${tip.x} ${tip.y} L ${base.x - dy * half} ${base.y + dx * half} L ${base.x + dy * half} ${base.y - dx * half} Z`;
}
