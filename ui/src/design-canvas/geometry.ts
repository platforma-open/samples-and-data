import type { ComputedRef, InjectionKey } from "vue";

/** A node box on the canvas. */
export type Box = { x: number; y: number; width: number; height: number };
/** A point on the canvas. */
export type Point = { x: number; y: number };
/** Where an arrow meets a node, and the outward direction there. */
export type End = Point & { normal: Point };
/** How far the panels over the canvas reach in from each edge, in screen pixels. */
export type Insets = { left: number; top: number; right: number };
/** The measured sizes of the panels over the canvas; an open wizard measures 0 until it is laid out. */
export type Panels = { wizard?: number; tools: number; topBar: number; analyses?: number };

/** How far the panels reach in from each edge, or `undefined` while the open wizard is not measured yet. */
export function panelInsets(panels: Panels, gap: number): Insets | undefined {
  if (panels.wizard === 0) {
    return undefined;
  }
  return {
    left: (panels.wizard ?? 0) + gap + panels.tools,
    top: gap + panels.topBar,
    right: panels.analyses === undefined ? 0 : panels.analyses + gap,
  };
}

/** The screen box of the canvas that no panel covers, less a margin on every side. */
export function freeArea(
  size: { width: number; height: number },
  covered: Insets,
  margin: number,
): Box {
  return {
    x: covered.left + margin,
    y: covered.top + margin,
    width: size.width - covered.left - covered.right - 2 * margin,
    height: size.height - covered.top - 2 * margin,
  };
}

/** The box of a laid-out canvas node; none until the node is measured. */
export function nodeBox(
  node: { computedPosition: Point; dimensions: { width: number; height: number } } | undefined,
): Box | undefined {
  if (node === undefined || node.dimensions.width === 0) {
    return undefined;
  }
  return { ...node.computedPosition, ...node.dimensions };
}

/** The least pan that brings a box into the free view; an axis it cannot fit on stays. */
export function revealShift(box: Box, free: Box): Point {
  const shift = (start: number, size: number, freeStart: number, freeSize: number) => {
    if (size > freeSize) {
      return 0;
    }
    return Math.max(0, freeStart - start) + Math.min(0, freeStart + freeSize - (start + size));
  };
  return {
    x: shift(box.x, box.width, free.x, free.width),
    y: shift(box.y, box.height, free.y, free.height),
  };
}

/** A canvas pan and zoom: a canvas point `p` shows at `p * zoom + (x, y)` on screen. */
export type View = Point & { zoom: number };

/** The view that shows a canvas box in the free screen box, zoomed out no further than `minZoom`. */
export function revealView(box: Box, view: View, free: Box, minZoom: number): View {
  if (free.width <= 0 || free.height <= 0) {
    return view;
  }
  const zoom = Math.max(
    minZoom,
    Math.min(view.zoom, free.width / box.width, free.height / box.height),
  );
  if (zoom === view.zoom) {
    const shift = revealShift(
      {
        x: box.x * zoom + view.x,
        y: box.y * zoom + view.y,
        width: box.width * zoom,
        height: box.height * zoom,
      },
      free,
    );
    return { x: view.x + shift.x, y: view.y + shift.y, zoom };
  }
  const place = (start: number, size: number, freeStart: number, freeSize: number) =>
    freeStart + Math.max(0, (freeSize - size * zoom) / 2) - start * zoom;
  return {
    x: place(box.x, box.width, free.x, free.width),
    y: place(box.y, box.height, free.y, free.height),
    zoom,
  };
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

const nearSteps = 32;

function nearEnd(pieces: Piece[], end: End): Point {
  const out = (point: Point) => (point.x - end.x) * end.normal.x + (point.y - end.y) * end.normal.y;
  return Array.from({ length: nearSteps + 1 }, (_, index) =>
    routeAt(pieces, index / nearSteps),
  ).reduce((best, point) =>
    Math.abs(out(point) - arrowRoom) < Math.abs(out(best) - arrowRoom) ? point : best,
  );
}

/** The ends of every link with known boxes, on the facing sides, spread in the order in which the arrows reach them. */
export function linkEnds(boxes: Map<string, Box>, links: Link[]): Map<string, LinkEnds> {
  const slots = links
    .map((link) => {
      const source = boxes.get(link.source);
      const target = boxes.get(link.target);
      if (source === undefined || target === undefined) {
        return undefined;
      }
      const [sourceSide, targetSide] = facingSides(source, target);
      const start = sideEnd(source, sourceSide);
      const end = sideEnd(target, targetSide);
      const pieces = route(start, end);
      return [
        {
          link: link.id,
          end: "from",
          node: link.source,
          box: source,
          side: sourceSide,
          near: nearEnd(pieces, start),
          other: center(target),
        },
        {
          link: link.id,
          end: "to",
          node: link.target,
          box: target,
          side: targetSide,
          near: nearEnd(pieces, end),
          other: center(source),
        },
      ] as const;
    })
    .filter((pair) => pair !== undefined)
    .flat();
  const placed = Map.groupBy(slots, (slot) => `${slot.node}\n${slot.side}`)
    .values()
    .flatMap((shared) => {
      const upright = shared[0]!.side === "left" || shared[0]!.side === "right";
      const along = (point: Point) => (upright ? point.y : point.x);
      return shared
        .toSorted(
          (left, right) =>
            along(left.near) - along(right.near) ||
            along(left.other) - along(right.other) ||
            left.link.localeCompare(right.link),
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

const sameEnd = (left: End, right: End) =>
  left.x === right.x &&
  left.y === right.y &&
  left.normal.x === right.normal.x &&
  left.normal.y === right.normal.y;

/** `next`, with each arrow whose ends did not move keeping its object from `previous`. */
export function keepUnmoved(
  previous: Map<string, LinkEnds> | undefined,
  next: Map<string, LinkEnds>,
): Map<string, LinkEnds> {
  return new Map(
    next.entries().map(([id, placed]) => {
      const old = previous?.get(id);
      const unmoved =
        old !== undefined && sameEnd(old.from, placed.from) && sameEnd(old.to, placed.to);
      return [id, unmoved ? old : placed];
    }),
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

/** One cubic piece of an arrow: its start, two control points and its end. */
export type Piece = [Point, Point, Point, Point];

const bendBeyond = 3 * arrowRoom;

const between = (from: Point, to: Point, share: number): Point => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
});

/** The pieces of an arrow: one curve, or across a wide gap a short curve to the end's level and a straight run into it, which stays in the row Clean up keeps free. */
export function route(start: End, end: End): Piece[] {
  const gap = (end.x - start.x) * start.normal.x + (end.y - start.y) * start.normal.y;
  const facing = start.normal.x === -end.normal.x && start.normal.y === -end.normal.y;
  if (!facing || gap <= bendBeyond) {
    return [curve(start, end)];
  }
  const turn: End = {
    x: start.normal.x === 0 ? end.x : start.x + start.normal.x * arrowRoom,
    y: start.normal.y === 0 ? end.y : start.y + start.normal.y * arrowRoom,
    normal: end.normal,
  };
  return [curve(start, turn), [turn, between(turn, end, 1 / 3), between(turn, end, 2 / 3), end]];
}

function segmentTouches(from: Point, to: Point, box: Box): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const bounds: [number, number][] = [
    [-dx, from.x - box.x],
    [dx, box.x + box.width - from.x],
    [-dy, from.y - box.y],
    [dy, box.y + box.height - from.y],
  ];
  const span = bounds.reduce<[number, number] | undefined>(
    (inside, [toward, room]) => {
      const at = room / toward;
      if (
        inside === undefined ||
        (toward === 0 && room < 0) ||
        (toward < 0 && at > inside[1]) ||
        (toward > 0 && at < inside[0])
      ) {
        return undefined;
      }
      if (toward === 0) {
        return inside;
      }
      return toward < 0
        ? [Math.max(inside[0], at), inside[1]]
        : [inside[0], Math.min(inside[1], at)];
    },
    [0, 1],
  );
  return span !== undefined;
}

/** Whether an arrow, as drawn between its ends with its head, touches a box. */
export function arrowTouches(ends: LinkEnds, box: Box): boolean {
  const points = [
    ...route(ends.from, outward(ends.to, headSize)).flatMap((piece) =>
      Array.from({ length: nearSteps + 1 }, (_, step) => pointAt(piece, step / nearSteps)),
    ),
    ends.to,
  ];
  return points.some((point, index) => index > 0 && segmentTouches(points[index - 1]!, point, box));
}

/** The arrows a selection box selects: those between boxed nodes, or the touched ones when the box holds no node. */
export function boxedArrows(
  nodes: ReadonlySet<string>,
  links: Link[],
  ends: Map<string, LinkEnds>,
  box: Box,
): Set<string> {
  const wanted = (link: Link) => {
    if (nodes.size > 0) {
      return nodes.has(link.source) && nodes.has(link.target);
    }
    const placed = ends.get(link.id);
    return placed !== undefined && arrowTouches(placed, box);
  };
  return new Set(links.filter(wanted).map((link) => link.id));
}

/** The SVG path of an arrow's pieces. */
export const routePath = (pieces: Piece[]) =>
  [
    `M ${pieces[0]![0].x} ${pieces[0]![0].y}`,
    ...pieces.map(
      ([, first, second, end]) =>
        `C ${first.x} ${first.y}, ${second.x} ${second.y}, ${end.x} ${end.y}`,
    ),
  ].join(" ");

const spanOf = ([start, first, second, end]: Piece) =>
  Math.hypot(first.x - start.x, first.y - start.y) +
  Math.hypot(second.x - first.x, second.y - first.y) +
  Math.hypot(end.x - second.x, end.y - second.y);

/** A point along an arrow's pieces, `t` from 0 to 1, each piece taking its share by length. */
export function routeAt(pieces: Piece[], t: number): Point {
  const spans = pieces.map(spanOf);
  const reached = spans.map((_, at) => spans.slice(0, at + 1).reduce((sum, span) => sum + span, 0));
  const wanted = t * reached.at(-1)!;
  const found = reached.findIndex((sum) => sum >= wanted);
  const index = found === -1 ? spans.length - 1 : found;
  const span = spans[index]!;
  if (span === 0) {
    return pieces[index]![0];
  }
  return pointAt(pieces[index]!, Math.min(1, (wanted - reached[index]! + span) / span));
}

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

const traceStep = 1.5;

function traceOf(pieces: Piece[]): { point: Point; along: number; tangent: Point }[] {
  const points = pieces.flatMap((piece, index) => {
    const count = Math.max(8, Math.ceil(spanOf(piece) / traceStep));
    const last = index === pieces.length - 1 ? 1 : 0;
    return Array.from({ length: count + last }, (_, at) => pointAt(piece, at / count));
  });
  const steps = points.map((point, at) =>
    at === 0 ? 0 : Math.hypot(point.x - points[at - 1]!.x, point.y - points[at - 1]!.y),
  );
  let reached = 0;
  const alongs = steps.map((step) => (reached += step));
  return points.map((point, at) => {
    const before = points[Math.max(0, at - 1)]!;
    const after = points[Math.min(points.length - 1, at + 1)]!;
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    return {
      point,
      along: alongs[at]!,
      tangent: { x: (after.x - before.x) / length, y: (after.y - before.y) / length },
    };
  });
}

const wave = { amplitude: 2.6, period: 14, leastPeriods: 3 };

/** A wavy line along an arrow's pieces: a sine across the arrow that eases to nothing over its first and last sixth. */
export function wavyPoints(pieces: Piece[]): Point[] {
  const trace = traceOf(pieces);
  const length = trace.at(-1)!.along;
  const periods = Math.max(wave.leastPeriods, Math.round(length / wave.period));
  const ease = length / 6;
  return trace.map(({ point, along, tangent }) => {
    const share = Math.min(1, along / ease, (length - along) / ease);
    const envelope = share * share * (3 - 2 * share);
    const offset = wave.amplitude * envelope * Math.sin((2 * Math.PI * periods * along) / length);
    return { x: point.x - tangent.y * offset, y: point.y + tangent.x * offset };
  });
}

const cut = { length: 10, gap: 5, lean: 2 };

/** The two slanted strokes, like `//`, across the middle of an arrow. */
export function doubleCut(pieces: Piece[]): [Point, Point][] {
  const trace = traceOf(pieces);
  const half = trace.at(-1)!.along / 2;
  const { point, tangent } = trace.find((sample) => sample.along >= half)!;
  const across = { x: -tangent.y * (cut.length / 2), y: tangent.x * (cut.length / 2) };
  const lean = { x: tangent.x * (cut.lean / 2), y: tangent.y * (cut.lean / 2) };
  return [-cut.gap / 2, cut.gap / 2].map((shift) => {
    const center = { x: point.x + tangent.x * shift, y: point.y + tangent.y * shift };
    return [
      { x: center.x + across.x - lean.x, y: center.y + across.y - lean.y },
      { x: center.x - across.x + lean.x, y: center.y - across.y + lean.y },
    ];
  });
}

/** The SVG path of straight lines through `points`. */
export const linePath = (points: Point[]) =>
  points
    .map((point, at) => `${at === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");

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
