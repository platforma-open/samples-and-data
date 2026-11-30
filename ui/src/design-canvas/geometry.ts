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

const normals: Point[] = [
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
];

function nearestSide(fx: number, fy: number) {
  const distances = [fx, 1 - fx, fy, 1 - fy];
  return distances.indexOf(Math.min(...distances));
}

/** The point on a box's border nearest to `point`, as fractions of the box. */
export function borderFraction(box: Box, point: Point): [number, number] {
  const fx = Math.min(1, Math.max(0, (point.x - box.x) / box.width));
  const fy = Math.min(1, Math.max(0, (point.y - box.y) / box.height));
  const side = nearestSide(fx, fy);
  return [side === 0 ? 0 : side === 1 ? 1 : fx, side === 2 ? 0 : side === 3 ? 1 : fy];
}

/** The canvas point of a stored fraction, with the outward direction of its side. */
export function endOf(box: Box, [fx, fy]: [number, number]): End {
  return {
    x: box.x + fx * box.width,
    y: box.y + fy * box.height,
    normal: normals[nearestSide(fx, fy)]!,
  };
}

const curvePull = { least: 30, shareOfLength: 1 / 3 };

/** The control points of the smooth curve from `start` to `end`. */
export function curve(start: End, end: End): [Point, Point, Point, Point] {
  const pull = Math.max(
    curvePull.least,
    Math.hypot(end.x - start.x, end.y - start.y) * curvePull.shareOfLength,
  );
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

/** The arrowhead at the end of a curve, as an SVG path. */
export function arrowhead(points: Point[], size = 8): string {
  const tip = points.at(-1)!;
  const back = pointAt(points, 0.97);
  const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
  const dx = (tip.x - back.x) / length;
  const dy = (tip.y - back.y) / length;
  const base = { x: tip.x - dx * size, y: tip.y - dy * size };
  const half = size / 2;
  return `M ${tip.x} ${tip.y} L ${base.x - dy * half} ${base.y + dx * half} L ${base.x + dy * half} ${base.y - dx * half} Z`;
}
