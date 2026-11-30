import type {
  DesignDraft,
  DesignPlace,
} from "@platforma-open/milaboratories.samples-and-data.model";
import { arrowsOf, parentsOf } from "./arrows";
import { arrowRoom } from "./geometry";
import { nodeSize } from "./sync";

const step = { x: nodeSize.width + arrowRoom * 1.5, y: nodeSize.height + 24 };

/** Places nodes in columns by their longest path from a root, and in rows by lineage: each subtree gets its own rows, and a node sits in the middle of its children. */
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
  const children = Map.groupBy(
    arrowsOf(draft)
      .filter((arrow) => shown.has(arrow.parent) && shown.has(arrow.child))
      .toSorted((left, right) => order.get(left.child)! - order.get(right.child)!),
    (arrow) => arrow.parent,
  );
  const rows = new Map<string, number>();
  let nextRow = 0;
  const place = (id: string) => {
    if (rows.has(id)) {
      return;
    }
    const own: string[] = [];
    for (const { child } of children.get(id) ?? []) {
      if (!rows.has(child)) {
        place(child);
        own.push(child);
      }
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
