import type {
  DesignDraft,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { arrowsOf, parentsOf } from "./arrows";
import type { Point } from "./geometry";
import { arrowRoom, facingSides } from "./geometry";
import { gridBelow, nodeSize } from "./sync";

const step = { x: nodeSize.width + arrowRoom * 1.5, y: nodeSize.height + 24 };

/** Places nodes in columns by their longest path from a root, and in rows by lineage: each subtree gets its own rows, and a node sits in the middle of its children. Arrows that skip a column run in a lane: the child's row stays free in every column they skip. */
export function layered(ids: string[], draft: Pick<DesignDraft, "materials">): DesignPlace[] {
  const shown = new Set(ids);
  const depths = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) {
      return known;
    }
    const depth =
      Math.max(
        -1,
        ...parentsOf(draft, id)
          .filter((parent) => shown.has(parent))
          .map(depthOf),
      ) + 1;
    depths.set(id, depth);
    return depth;
  };
  const order = new Map(ids.map((id, index) => [id, index]));
  const arrows = arrowsOf(draft)
    .filter((arrow) => shown.has(arrow.parent) && shown.has(arrow.child))
    .toSorted((left, right) => order.get(left.child)! - order.get(right.child)!);
  const laneFrom = new Map(
    Map.groupBy(arrows, (arrow) => arrow.child)
      .entries()
      .map(([child, into]): [string, number] => [
        child,
        Math.min(...into.map((arrow) => depthOf(arrow.parent))) + 1,
      ])
      .filter(([child, column]) => column < depthOf(child)),
  );
  const cell = (child: string, column: number) => `lane\n${child}\n${column}`;
  const lanes = laneFrom.entries().flatMap(([child, start]) => {
    const stops = [
      ...Array.from({ length: depthOf(child) - start }, (_, index) => cell(child, start + index)),
      child,
    ];
    return stops.slice(1).map((stop, index) => ({ from: stops[index]!, to: stop, owns: true }));
  });
  const links = [
    ...arrows.map(({ parent, child }) =>
      depthOf(child) - depthOf(parent) > 1
        ? { from: parent, to: cell(child, depthOf(parent) + 1), owns: true }
        : { from: parent, to: child, owns: !laneFrom.has(child) },
    ),
    ...lanes,
  ];
  const children = Map.groupBy(links, (link) => link.from);
  const laneNext = new Map(lanes.map((link) => [link.from, link.to]));
  const rows = new Map<string, number>();
  let nextRow = 0;
  const place = (id: string) => {
    if (rows.has(id)) {
      return;
    }
    const own: string[] = [];
    for (const { to: child, owns } of children.get(id) ?? []) {
      if (owns && !rows.has(child)) {
        place(child);
        own.push(child);
      }
    }
    const next = laneNext.get(id);
    if (next !== undefined) {
      rows.set(id, rows.get(next)!);
      return;
    }
    if (own.length === 0) {
      rows.set(id, nextRow++);
      return;
    }
    rows.set(id, (rows.get(own[0]!)! + rows.get(own.at(-1)!)!) / 2);
  };
  const roots = ids.filter((id) => parentsOf(draft, id).every((parent) => !shown.has(parent)));
  for (const id of [...roots, ...ids]) {
    place(id);
  }
  return ids.map((id) => ({ id, x: depthOf(id) * step.x, y: rows.get(id)! * step.y }));
}

/** Moves the child and the nodes beyond it, in the rows of the child's connected drawing, until a node fits between `parent` and `child`; returns that node's place. */
export function roomBetween(
  draft: Pick<DesignDraft, "materials" | "layout">,
  parent: string,
  child: string,
): { layout: DesignPlace[]; at: Point } {
  const { layout } = draft;
  const from = layout.find((place) => place.id === parent)!;
  const to = layout.find((place) => place.id === child)!;
  const box = (place: DesignPlace) => ({ ...place, ...nodeSize });
  const [side] = facingSides(box(from), box(to));
  const axis = side === "left" || side === "right" ? "x" : "y";
  const cross = axis === "x" ? "y" : "x";
  const size = axis === "x" ? nodeSize.width : nodeSize.height;
  const crossSize = axis === "x" ? nodeSize.height : nodeSize.width;
  const away = to[axis] >= from[axis] ? 1 : -1;
  const gap = away * (to[axis] - from[axis]) - size;
  const shift = away * Math.max(0, size + 2 * arrowRoom - gap);
  const neighbors = Map.groupBy(
    arrowsOf(draft).flatMap((arrow) => [
      [arrow.parent, arrow.child],
      [arrow.child, arrow.parent],
    ]),
    ([id]) => id,
  );
  const reach = (ids: Set<string>): Set<string> => {
    const next = ids.union(
      new Set(
        ids
          .values()
          .flatMap((id) => neighbors.get(id) ?? [])
          .map(([, other]) => other),
      ),
    );
    return next.size === ids.size ? ids : reach(next);
  };
  const lineage = reach(new Set([child]));
  const spans = layout.filter((place) => lineage.has(place.id)).map((place) => place[cross]);
  const band = { start: Math.min(...spans), end: Math.max(...spans) + crossSize };
  const moved = layout.map((place) =>
    place.id !== parent &&
    away * (place[axis] - to[axis]) >= 0 &&
    place[cross] < band.end &&
    place[cross] + crossSize > band.start
      ? { ...place, [axis]: place[axis] + shift }
      : place,
  );
  return {
    layout: moved,
    at: {
      x: (from.x + to.x) / 2,
      y: (from.y + to.y) / 2,
      [axis]: (from[axis] + to[axis] + shift) / 2,
    },
  };
}

/** The drawing laid out again from its top-left corner, as the wizard lays out its drafts. */
export function cleanedUp(draft: Pick<DesignDraft, "materials" | "layout">): DesignPlace[] {
  const linked = new Set(arrowsOf(draft).flatMap((arrow) => [arrow.parent, arrow.child]));
  const unsequenced = new Set(
    draft.materials.filter((material) => !material.sequenced).map((material) => material.id),
  );
  const reading = readingOrder(draft.layout);
  const kept = (id: string) => linked.has(id) || unsequenced.has(id);
  const lineage = layered(reading.filter(kept), draft);
  const loose = gridBelow(
    lineage,
    reading.filter((id) => !kept(id)),
  );
  const placed = new Map(
    fromCorner([...lineage, ...loose], draft.layout).map((place) => [place.id, place]),
  );
  return draft.layout.map((place) => placed.get(place.id)!);
}

/** The places of `ids` laid out by the arrows between them from their top-left corner, as Clean up does; none when no arrow joins two of them. */
export function arrangedByArrows(
  draft: Pick<DesignDraft, "materials" | "layout">,
  ids: Set<string>,
): DesignPlace[] | undefined {
  if (!arrowsOf(draft).some((arrow) => ids.has(arrow.parent) && ids.has(arrow.child))) {
    return undefined;
  }
  const chosen = draft.layout.filter((place) => ids.has(place.id));
  return fromCorner(layered(readingOrder(chosen), draft), chosen);
}

const readingOrder = (places: DesignPlace[]) =>
  places
    .toSorted((upper, lower) => upper.y - lower.y || upper.x - lower.x)
    .map((place) => place.id);

function fromCorner(places: DesignPlace[], before: DesignPlace[]): DesignPlace[] {
  const left = Math.min(...before.map((place) => place.x));
  const top = Math.min(...before.map((place) => place.y));
  return places.map((place) => ({ id: place.id, x: place.x + left, y: place.y + top }));
}
